# BodaManager — Database Schema

Source of truth: [`packages/database/prisma/schema.prisma`](../packages/database/prisma/schema.prisma). This document explains *why* the schema looks the way it does. Field-level detail lives in the Prisma file.

## 1. Conventions

| Concern | Rule |
|---|---|
| Primary keys | `cuid()` strings. Not sequential, so they cannot be enumerated |
| Tenancy | Every tenant-owned table has `organizationId` + an index that starts with it |
| Money | `Decimal(14,2)`. The domain layer computes in integer cents |
| Business dates | `@db.Date` (obligation periods, attendance, leave, expenses) interpreted in `Organization.timezone` |
| Instants | `timestamptz` UTC (`createdAt`, `submittedAt`, `reviewedAt`, …) |
| Soft delete | `archivedAt` (riders, motorbikes, branches), `deletedAt` (files/documents), `voidedAt` (expenses) |
| Immutability | Financial history tables are append-only (see §5) |
| Naming | PascalCase models, camelCase columns (Prisma defaults) |

## 2. Entity map

```
Organization ─┬─ OrganizationSettings (1:1)
              ├─ OrganizationCounter (receipt / rider-code sequences)
              ├─ Membership ── User (OWNER | MANAGER)
              ├─ Branch ── Motorbike
              ├─ Subscription ── SubscriptionPlan
              │        └─ SubscriptionPayment
              ├─ LeaveType
              ├─ Announcement
              ├─ Rider ──┬─ User (rider login, 1:1, optional)
              │          ├─ RiderDocument ── StoredFile
              │          ├─ RiderAssignment ── Motorbike
              │          ├─ RemittanceSchedule ── PaymentObligation ─┬─ PaymentAllocation ── Payment
              │          │                                          └─ PaymentAdjustment
              │          ├─ Payment ── PaymentDispute
              │          ├─ Attendance
              │          ├─ LeaveRequest ── RequestAttachment
              │          ├─ SickOffRequest ── RequestAttachment
              │          └─ Incident
              └─ Motorbike ─┬─ MotorbikeDocument
                            ├─ MaintenanceSchedule ── MaintenanceRecord ── MaintenancePart
                            ├─ Expense
                            └─ Incident

User ─┬─ Session, UserToken, AuthEvent
      └─ Notification ── NotificationDelivery
AuditLog, PlatformSetting, SupportAccessGrant (platform level)
```

## 3. Mapping to the brief's entity list

| Brief entity | Implementation |
|---|---|
| Organization, OrganizationSettings | Same names |
| User | `User` (+ `Session`, `UserToken`, `AuthEvent`) |
| Role, Permission | **Static matrix in code** (`packages/shared/src/permissions.ts`): `OrgRole` enum on `Membership`, `PlatformRole` on `User`. DB-driven custom roles are a later feature (see USER_ROLES_AND_PERMISSIONS.md §5) |
| UserOrganization | `Membership` |
| SubscriptionPlan, Subscription | Same, + `SubscriptionPayment` (manually recorded platform revenue) |
| Rider, RiderDocument, Motorbike, MotorbikeDocument, RiderAssignment | Same |
| RemittanceSchedule, PaymentObligation, Payment, PaymentAllocation, PaymentAdjustment, PaymentDispute | Same |
| Attendance, LeaveType, LeaveRequest, SickOffRequest | Same, + `RequestAttachment` |
| MaintenanceRecord, MaintenanceSchedule, Expense, Incident | Same, + `MaintenancePart` |
| Notification, Announcement, AuditLog | Same, + `NotificationDelivery` (future channels) |
| (added) | `Branch`, `StoredFile`, `OrganizationCounter`, `PlatformSetting`, `SupportAccessGrant` |

## 4. The financial model

```
RemittanceSchedule  ──generates──▶  PaymentObligation   "what the rider owes for a period"
                                        ▲      ▲
                         PaymentAllocation   PaymentAdjustment
                         "how approved        "waivers, penalties,
                          money settled it"    corrections, reversals"
                                ▲
                             Payment               "what the rider declared + owner verdict"
```

### Derived values (never stored as primary facts)

| Value | Definition |
|---|---|
| Effective due (obligation) | `amountDue + amountAdjusted` (adjustments are signed) |
| Obligation outstanding | `max(0, effectiveDue − amountSettled)` |
| `amountSettled` | Σ `PaymentAllocation.amount` where `reversedAt IS NULL`. Cached on the obligation and written in the same transaction as the allocation |
| `amountAdjusted` | Σ `PaymentAdjustment.amount` for the obligation. Cached the same way |
| Rider credit | Σ `Payment.unallocatedAmount` where `status = APPROVED` |
| Rider balance | Σ obligation outstanding (status OPEN/PARTIALLY_SETTLED) − rider credit |
| Collected (period) | Σ `Payment.amount` where `status = APPROVED` and `reviewedAt` (or `paidOn`, selectable) in period. Reversed payments are excluded |
| Expected (period) | Σ effective due of obligations with `periodStart` in period, excluding WAIVED |

### Obligation status machine

```
OPEN ──allocate(part)──▶ PARTIALLY_SETTLED ──allocate(rest)──▶ SETTLED
  │                                ▲                              │
  └─ waiver to 0 ─▶ WAIVED         └────── reversal ◀─────────────┘
```

Status is recomputed by `deriveObligationStatus(effectiveDue, settled)` whenever caches change.

### Payment status machine

```
PENDING ──approve──▶ APPROVED ──reverse──▶ REVERSED
   │
   └──reject──▶ REJECTED ──dispute──▶ DISPUTED ──approve──▶ APPROVED
                                          └──uphold──▶ REJECTED
```

Transitions are defined once in `packages/shared/src/state-machines.ts` and enforced by conditional `UPDATE … WHERE status IN (…)`.

## 5. Integrity constraints

### Declared in Prisma
- `Rider`: unique `(organizationId, riderCode)`, `(organizationId, nationalId)`, `(organizationId, phone)`.
- `Motorbike`: unique `(organizationId, registrationNumber)`.
- `PaymentObligation`: unique `(scheduleId, periodStart)` makes generation idempotent.
- `Payment`: unique `(organizationId, receiptNumber)`, `(organizationId, idempotencyKey)`.
- `Attendance`: unique `(riderId, date)`.
- `Membership`: unique `(userId, organizationId)`.

### Added in raw SQL migration (`prisma/migrations/*_constraints/migration.sql`)
```sql
-- one active assignment per rider (motorbikes may be shared)
CREATE UNIQUE INDEX rider_assignment_one_active_per_rider
  ON "RiderAssignment" ("riderId") WHERE "endsAt" IS NULL;

-- one active remittance schedule per rider
CREATE UNIQUE INDEX remittance_schedule_one_active_per_rider
  ON "RemittanceSchedule" ("riderId") WHERE "effectiveTo" IS NULL;

-- money sanity
ALTER TABLE "Payment"           ADD CONSTRAINT payment_amount_positive      CHECK (amount > 0);
ALTER TABLE "Payment"           ADD CONSTRAINT payment_unallocated_range    CHECK ("unallocatedAmount" >= 0 AND "unallocatedAmount" <= amount);
ALTER TABLE "PaymentAllocation" ADD CONSTRAINT allocation_amount_positive   CHECK (amount > 0);
ALTER TABLE "PaymentObligation" ADD CONSTRAINT obligation_amounts_valid     CHECK ("amountDue" >= 0 AND "amountSettled" >= 0);
ALTER TABLE "Expense"           ADD CONSTRAINT expense_amount_positive      CHECK (amount > 0);
ALTER TABLE "LeaveRequest"      ADD CONSTRAINT leave_dates_ordered          CHECK ("endDate" >= "startDate");
ALTER TABLE "SickOffRequest"    ADD CONSTRAINT sickoff_dates_ordered        CHECK ("expectedReturnDate" >= "startDate");
```

## 6. Index strategy

Every hot list query is `organizationId = ? AND <filter> ORDER BY <time>`, so composite indexes lead with `organizationId`:

| Query | Index |
|---|---|
| Pending payment queue | `Payment(organizationId, status, submittedAt)` |
| Rider payment history | `Payment(organizationId, riderId, submittedAt)` |
| Duplicate reference check | `Payment(organizationId, transactionReference)` |
| Collections by approval date | `Payment(organizationId, reviewedAt)` |
| Rider open obligations (FIFO) | `PaymentObligation(organizationId, riderId, status, dueAt)` |
| Expected collections by day | `PaymentObligation(organizationId, periodStart)` |
| Bike profitability | `PaymentObligation(organizationId, motorbikeId, periodStart)`, `Expense(organizationId, motorbikeId, expenseDate)` |
| Attendance register | `Attendance(organizationId, date)` |
| Expiry alerts | `Motorbike(organizationId, insuranceExpiry)`, `RiderDocument(organizationId, expiresOn)`, `MaintenanceSchedule(organizationId, nextDueOn)` |
| Inbox | `Notification(userId, readAt, createdAt)` |
| Audit browsing | `AuditLog(organizationId, createdAt)`, `(entityType, entityId)` |

## 7. Deletion, archival and retention

| Data | Policy |
|---|---|
| Payment, PaymentAllocation, PaymentAdjustment, PaymentDispute, PaymentObligation | **Never deleted.** No delete endpoints. FK `onDelete: Restrict` blocks cascades from riders/bikes |
| RiderAssignment, RemittanceSchedule | Never deleted. Ended via `endsAt` / `effectiveTo` |
| Rider, Motorbike | Archived (`archivedAt`), hidden from default lists, kept for history. Rider PII can be **anonymised** on a verified erasure request once the legal retention period has passed (7 years for financial records under the Kenya Revenue Authority's rules); the financial rows stay, linked to the anonymised rider |
| Expense | Voided, never deleted |
| Documents / files | Soft-deleted (`deletedAt`); objects purged from storage after 30 days |
| Notification | May be purged after 180 days |
| Session, UserToken | Expired rows purged after 30 days |
| AuthEvent | 1 year |
| AuditLog | 7 years, append-only (Phase 7: `REVOKE UPDATE, DELETE` from the app role) |
| Organization | Deactivated, not deleted. Hard deletion only through a documented offboarding runbook after the retention period |

## 8. Seed data

`apps/api/src/database/seed.ts` (run with `npm run db:seed`) boots the Nest application context and creates a platform admin, plans, and one demo organisation ("Kariuki Boda Ventures") with bikes, riders, assignments, schedules and 30 days of obligations, payments and approvals generated **through the same domain functions** as production, so the demo figures reconcile. It refuses to run when `NODE_ENV=production`.

# BodaManager — System Architecture

## 1. Overview

An API-first **modular monolith**: one NestJS service, one PostgreSQL database, and three thin Nuxt front-ends that share a design-system layer. No business rule lives in the front-ends. Each one is a client of the REST API, and future Flutter apps are clients of the same API.

```
                       ┌───────────────────────────────────────────────┐
 admin.…  (Nuxt 4) ───▶│                                               │
 app.…    (Nuxt 4) ───▶│   API  (NestJS 11, /api/v1, REST + JSON)      │──▶ PostgreSQL 16
 rider.…  (Nuxt 4 PWA)▶│   ├─ Auth / Sessions / RBAC / Tenant guard     │──▶ Redis (BullMQ jobs, rate limits) [optional in dev]
 Flutter (future)  ───▶│   ├─ Domain modules (see §3)                   │──▶ Object storage (S3 / GCS / local disk)
                       │   └─ Scheduler (obligations, expiries, status) │──▶ Channels: in-app │ SMS* │ WhatsApp* │ email*
                       └───────────────────────────────────────────────┘          (* future adapters)
```

## 2. Monorepo

```
bodamanager/
├── apps/
│   ├── api/        NestJS REST API (port 4000)
│   ├── owner/      Nuxt 4 — Owner dashboard (port 3001)
│   ├── rider/      Nuxt 4 — Rider PWA (port 3002)
│   └── admin/      Nuxt 4 — Platform console (port 3003)
├── packages/
│   ├── database/   Prisma schema, migrations, seed, client export
│   ├── shared/     Enums, types, money (integer cents), dates (org TZ), allocation engine, permission matrix
│   ├── validation/ Zod schemas = the API contract (used by API pipes and by front-end forms)
│   ├── ui/         Nuxt layer: design tokens (Tailwind v4), components, API client, auth store
│   └── config/     Shared tsconfig bases
└── docs/
```

npm workspaces (no extra tool needed). `shared` and `validation` are built with `tsup` to dual ESM/CJS so both Nest (CJS) and Nuxt (ESM) can use them.

**Why one service:** the domain is tightly coupled (payments ↔ obligations ↔ leave ↔ attendance) and the team is small. Module boundaries inside the monolith are kept strict (each module owns its tables, and other modules go through its service), so a module can be split out later if needed.

## 3. Backend modules (`apps/api/src/modules`)

| Module | Owns | Notes |
|---|---|---|
| `auth` | User credentials, Session, UserToken, AuthEvent | Argon2id, JWT access (15 min) + rotating opaque refresh (30 d), reuse detection |
| `platform` | Organization (admin view), SubscriptionPlan, Subscription, SubscriptionPayment, PlatformSetting | `PlatformRole` guard; aggregates only |
| `organizations` | Organization (tenant view), OrganizationSettings, Membership, Branch | Owner self-service |
| `riders` | Rider, RiderDocument | Rider login provisioning through `auth` |
| `motorbikes` | Motorbike, MotorbikeDocument | |
| `assignments` | RiderAssignment | Invariants F1–F3 |
| `remittance` | RemittanceSchedule, PaymentObligation, PaymentAdjustment | Obligation generator (pure planner + idempotent writer) |
| `payments` | Payment, PaymentAllocation, PaymentDispute | Approve/reject/reverse in serializable-safe transactions |
| `attendance` | Attendance | |
| `leave` | LeaveType, LeaveRequest, SickOffRequest, RequestAttachment | Emits events consumed by `remittance` + `attendance` |
| `fleet-ops` | MaintenanceSchedule, MaintenanceRecord, MaintenancePart, Expense, Incident | |
| `files` | StoredFile | Storage driver abstraction, signed URLs |
| `notifications` | Notification, NotificationDelivery, Announcement | Channel abstraction |
| `reports` | — (read models) | SQL aggregates, CSV/PDF renderers |
| `dashboard` | — (read models) | Owner, rider and admin KPIs from live queries |
| `audit` | AuditLog | `AuditService.record()` used inside the caller's transaction |

Cross-module side effects (e.g. *leave approved → waive obligations + write attendance*) go through Nest's `EventEmitter2` **inside the same DB transaction** where correctness depends on it (direct service call with the `tx` client), and through events only for best-effort work (notifications).

## 4. Multi-tenancy

**Model:** shared database, shared schema, `organizationId` on every tenant-owned row.

**Enforcement, in depth:**

1. **Authentication** – `JwtAuthGuard` resolves `req.user` (id, platformRole).
2. **Tenant resolution** – `TenantGuard` on every `/org/*` route:
   - Owner/manager: `X-Organization-Id` header → must match an `ACTIVE` `Membership` and an organisation that is not `SUSPENDED`/`DEACTIVATED`. Otherwise `403`.
   - Rider: tenant comes from `Rider.userId = req.user.id`. The header is ignored. Rider routes live under `/me/*` and are scoped by `riderId` as well.
   - Platform admins have **no** membership, so they cannot reach `/org/*` at all.
3. **Permission check** – `@RequirePermission('payments.approve')` against the static matrix in `@bodamanager/shared`.
4. **Query scoping** – every service method takes a `TenantContext` and every Prisma query includes `organizationId`. Lookups by id use `findFirst({ where: { id, organizationId } })` and throw `404` on a miss (never `403`, so ids cannot be enumerated).
5. **Referential checks** – when a request references another entity (e.g. assign rider X to bike Y), *both* are loaded with the tenant filter before any write.
6. **Tests** – e2e suite creates two organisations and asserts every list/read/write endpoint returns 404/empty across tenants (see §10).

A Postgres Row-Level Security policy set is prepared as a hardening step for Phase 7 (`SET app.org_id` per transaction).

## 5. Authentication and sessions

| Concern | Decision |
|---|---|
| Identifier | Normalised phone (`+2547XXXXXXXX`) or email |
| Hashing | Argon2id (`@node-rs/argon2`, m=19 MiB, t=2) |
| Access token | JWT HS256, 15 min, claims `{ sub, pr (platformRole), sid }` |
| Refresh token | 256-bit random, stored as SHA-256 hash in `Session`, 30-day sliding, **rotated on every use**; reuse of a rotated token revokes the whole session family |
| Web transport | Refresh token in `HttpOnly; Secure; SameSite=Lax` cookie scoped to `/api/v1/auth`; access token held in memory only |
| Mobile transport | Same endpoints return `refreshToken` in the body when `X-Client: mobile` |
| Brute force | `@nestjs/throttler`: 5 login attempts/min per IP+identifier; lock-out alerts in `AuthEvent` |
| Activation | Owner-created rider accounts get a one-time password with `mustChangePassword = true` |
| Reset | `UserToken` (hashed, 30 min). Delivered via the notification channel abstraction (console/dev mailbox in MVP) |

Same-origin in all environments: each Nuxt app proxies `/api/**` to the API (Nitro `routeRules`), so cookies stay first-party and CORS is not needed for browsers.

## 6. Financial integrity

- **Amounts:** `Decimal(14,2)` columns. The domain layer converts to **integer cents** (`Money` helpers in `shared`) for all arithmetic and converts back on write.
- **Obligation ≠ Payment ≠ Allocation:** balances are derived only from allocations and adjustments. `PaymentObligation.amountSettled` is a cache maintained in the *same transaction* as the allocation writes, and a reconciliation query (`/org/reports/reconciliation`) checks it against `Σ allocations`.
- **Approval transaction:**
  1. `UPDATE payment SET status='APPROVED', version=version+1 … WHERE id=? AND organization_id=? AND status IN ('PENDING','DISPUTED')`, which must affect exactly one row.
  2. `SELECT … FROM payment_obligation WHERE rider_id=? AND status IN ('OPEN','PARTIALLY_SETTLED') ORDER BY due_at FOR UPDATE` (serialises concurrent approvals for one rider).
  3. Run the pure `allocateFifo()` engine, insert allocations, update obligation caches, set `unallocatedAmount`.
  4. Next receipt number from `OrganizationCounter` (`UPDATE … SET value = value + 1 RETURNING value`).
  5. Write the audit log. Commit. Then emit `payment.approved` → notification.
- **Idempotency:** declarations accept an `Idempotency-Key` header (unique per org), so retries on flaky rider connections do not create duplicates.
- **Immutability:** there is no `DELETE` route for payments, allocations, adjustments or assignments. Updates are limited to status transitions defined in a state machine (`shared/state-machines.ts`).

## 7. Time

All timestamps are stored as `timestamptz` (UTC). Business dates (obligation period, attendance date, leave range, expense date) are stored as `date` and interpreted in the **organisation timezone** (default `Africa/Nairobi`). `shared/dates.ts` provides `orgToday(tz)` and `zonedDayRange(date, tz)` so "today" means the same thing in the API, reports and UI.

## 8. Files

`StorageDriver` interface (`put`, `getSignedUrl`, `delete`) with `LocalDiskDriver` (dev) and `S3Driver` (prod; GCS via S3-interop or a native driver). Objects are private. Clients get **5-minute signed URLs** from an authorised endpoint (`GET /org/files/:id/url`). Uploads are checked for MIME by magic bytes, limited to 10 MB, and restricted to `image/jpeg|png|webp` and `application/pdf`. `sensitivity = MEDICAL` files are only visible to owners (not managers) and the uploading rider, and every access is audited.

## 9. Notifications

```
NotificationService.notify({ userIds, type, title, body, entity })
   ├─ writes Notification rows (in-app inbox)          ← MVP
   └─ enqueues NotificationDelivery per enabled channel
         └─ ChannelAdapter { channel, send(delivery) }  ← SmsAdapter (Africa's Talking), WhatsAppAdapter (Cloud API), EmailAdapter: future
```

Templates are keyed by `type` (e.g. `PAYMENT_APPROVED`) so SMS/WhatsApp templates can be registered later without touching domain code.

## 10. Background jobs

| Job | Schedule (org TZ) | MVP runner |
|---|---|---|
| Generate obligations up to today | 00:05 daily + lazily on read | `@nestjs/schedule` in-process |
| Apply rider credit to new obligations | after generation | same |
| Leave/sick-off status transitions | 00:10 daily | same |
| Expiry reminders (insurance, inspection, licence, maintenance) | 07:00 daily | same |
| Subscription expiry | 01:00 daily | same |

All jobs are idempotent. When `REDIS_URL` is set, they move to BullMQ queues (same processors) for horizontal scaling.

## 11. Front-end architecture

- **Nuxt 4, SPA mode (`ssr: false`)** for owner and admin (authenticated dashboards gain nothing from SSR). **Rider: SPA + PWA** (service worker caches the shell and the last-known dashboard).
- **`packages/ui` is a Nuxt layer:** Tailwind v4 theme tokens, `Bm*` components, `useApi()` (fetch wrapper with token refresh and typed errors), `useAuthStore()` (Pinia), formatters (KES, dates in org TZ), and the `auth` route middleware.
- Forms validate with the **same Zod schemas** as the API (`@bodamanager/validation`), so error messages match.
- Charts are lightweight in-house SVG components (no 200 KB chart library in the rider bundle).

## 12. Environments and deployment

| Env | Notes |
|---|---|
| local | `docker compose up db` (Postgres 16) · `npm run dev` |
| staging / prod | API container on Cloud Run / ECS Fargate; Postgres on Cloud SQL / RDS (PITR backups, 7-day retention min); static Nuxt builds on CDN (Cloud Storage + CDN / S3 + CloudFront); object storage bucket private |

Configuration comes only from environment variables (documented in the repo-root `.env.example`; locally loaded from `.env`), validated at boot with Zod. Secrets live in Secret Manager / SSM. Nothing is hardcoded.

## 13. Observability

Structured JSON logs (`pino`), a request id per request propagated in the `X-Request-Id` header, and `/healthz` (liveness) and `/readyz` (DB ping). Error responses follow one shape: `{ error: { code, message, details?, requestId } }`.

## 14. Architectural risks and mitigations

| Risk | Mitigation |
|---|---|
| Cross-tenant data leak through a forgotten filter | TenantContext required by every service signature; isolation e2e suite; RLS hardening in Phase 7 |
| Double approval / race between two owner tabs | Conditional status update + row locks + idempotency keys |
| Obligation drift when schedules or leave change | Obligations immutable; changes via adjustments; reconciliation report |
| Timezone bugs around midnight | All business dates computed in org TZ via one helper; tests at 23:59/00:01 EAT |
| Rider app on slow networks | Small SPA bundle, PWA caching, idempotent retries, optimistic "pending" state |
| Future M-Pesa integration | `Payment.source` enum (add `MPESA_C2B`), `transactionReference` normalised, reconciliation fits the existing approval transaction |
| Scope creep | Phase gates in IMPLEMENTATION_ROADMAP.md |

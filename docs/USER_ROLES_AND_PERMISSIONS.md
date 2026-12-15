# BodaManager — User Roles and Permissions

The permission matrix is defined in code once, in [`packages/shared/src/permissions.ts`](../packages/shared/src/permissions.ts). The API enforces it with `@RequirePermission()`, and the front-ends read it only to hide controls. **Hiding a control is never a security boundary.**

## 1. Actors

| Actor | How identified | Scope |
|---|---|---|
| `SUPER_ADMIN` | `User.platformRole` | Platform: organisations, plans, subscriptions, users, settings, audit |
| `SUPPORT` | `User.platformRole` | Platform, read-mostly |
| `OWNER` | `Membership.role` in an organisation | Everything inside their organisation |
| `MANAGER` | `Membership.role` | Day-to-day operations in the organisation. No reversals, adjustments, settings, medical files or audit log |
| `RIDER` | `Rider.userId = User.id` | Only their own records, under `/me/*` |
| `SYSTEM` | Scheduler jobs | Writes audit entries as `actorRole = SYSTEM` |

A user can hold a platform role **or** organisation memberships **or** a rider profile. The API refuses to create overlapping identities in Release 1 (same phone as a rider and an owner needs two accounts). This keeps the three products apart and is simple to relax later.

## 2. Organisation permission matrix

| Permission | Owner | Manager | Notes |
|---|:-:|:-:|---|
| `org.read` | ✅ | ✅ | |
| `org.update` | ✅ | — | Profile, settings, leave policy, leave types |
| `members.manage` | ✅ | — | Invite managers (UI later) |
| `riders.read` | ✅ | ✅ | National ID masked for managers (`•••• 5678`) |
| `riders.write` | ✅ | ✅ | Create/edit/status |
| `riders.credentials` | ✅ | ✅ | Issue/reset a rider's one-time password |
| `motorbikes.read` / `motorbikes.write` | ✅ | ✅ | |
| `assignments.manage` | ✅ | ✅ | |
| `remittance.read` | ✅ | ✅ | |
| `remittance.manage` | ✅ | — | Changing what a rider owes is an owner decision |
| `payments.read` | ✅ | ✅ | |
| `payments.approve` | ✅ | ✅ | Approve/reject/resolve disputes |
| `payments.record` | ✅ | ✅ | Owner-recorded (already approved) payments |
| `payments.reverse` | ✅ | — | Reason required, audited |
| `payments.adjust` | ✅ | — | Waivers, penalties, corrections |
| `attendance.read` / `attendance.write` | ✅ | ✅ | |
| `leave.read` / `leave.decide` | ✅ | ✅ | Leave + sick-off decisions |
| `medical.read` | ✅ | — | Sick-off attachments, `MEDICAL` files |
| `fleetops.read` / `fleetops.write` | ✅ | ✅ | Maintenance, expenses, incidents |
| `expenses.void` | ✅ | — | |
| `reports.read` / `reports.export` | ✅ | ✅ | |
| `announcements.write` | ✅ | ✅ | |
| `audit.read` | ✅ | — | Organisation audit log |
| `files.upload` | ✅ | ✅ | |

## 3. Rider permissions (self-scope)

| Permission | Endpoint family |
|---|---|
| `self.read` | `GET /me/*` (dashboard, obligations, payments, leave, notifications) |
| `self.payments.declare` | `POST /me/payments`, `POST /me/payments/:id/dispute` |
| `self.leave.apply` | `POST /me/leave`, `POST /me/leave/:id/cancel` |
| `self.sickoff.report` | `POST /me/sick-offs`, `POST /me/sick-offs/:id/respond` |
| `self.profile.update` | `PATCH /me/profile` (phone/email/emergency contact/residence only) |

A rider whose status is `TERMINATED` can still sign in and read their history (needed for disputes and receipts) but cannot declare payments or apply for leave.

## 4. Platform permission matrix

| Permission | Super admin | Support |
|---|:-:|:-:|
| `platform.dashboard` | ✅ | ✅ |
| `platform.orgs.read` | ✅ | ✅ |
| `platform.orgs.write` (create, status, plan) | ✅ | — |
| `platform.users.read` | ✅ | ✅ |
| `platform.users.write` (activate/deactivate, force logout) | ✅ | — |
| `platform.plans.write` | ✅ | — |
| `platform.subscriptions.write` | ✅ | — |
| `platform.settings.write` | ✅ | — |
| `platform.audit.read` | ✅ | ✅ |

### What platform staff can see

- **Can see:** organisation profile, owner names and contact details, fleet size, rider count, subscription and billing data, aggregate activity counts, auth events, the platform audit log.
- **Cannot see:** individual riders, payments, amounts collected, attendance, leave, medical files, documents. Platform routes have no access to tenant tables beyond `COUNT(*)`.
- **Exceptional access:** a `SupportAccessGrant` created **by the owner** (time-boxed, with a reason) is required. While it is active, the support user gets read-only `MANAGER`-equivalent access, every request is written to the organisation's audit log, and the owner sees a banner. *(Schema in Release 1, UI in Phase 7.)*

## 5. Enforcement layers

1. `JwtAuthGuard`: valid access token, session not revoked, user `ACTIVE`.
2. `PlatformGuard` (`/admin/*`): `platformRole` present + `@RequirePermission`.
3. `TenantGuard` (`/org/*`): resolves `TenantContext { organizationId, userId, role, timezone }` from `X-Organization-Id` + an active membership in an active organisation.
4. `RiderGuard` (`/me/*`): resolves `RiderContext { organizationId, riderId, userId }` from the rider's own record. The organisation must be active.
5. `PermissionGuard`: `hasPermission(role, permission)`.
6. **Service layer:** every query filters by `organizationId` (and `riderId` for `/me`). Foreign ids in request bodies are re-loaded under the same filter.
7. **Subscription limits:** creating a rider or motorbike checks the plan's limits (`402 PLAN_LIMIT_REACHED`). A `SUSPENDED` organisation is read-only for owners and blocked for riders.

**Future custom roles:** the brief lists `Role` and `Permission` entities. Release 1 deliberately uses a fixed, tested matrix, because owners asked for "owner" and "manager", not a role editor. The permission keys above are stable, so moving to DB-backed roles later means adding `Role` / `RolePermission` tables and changing only `hasPermission()`.

## 6. Test obligations

- Every permission row above has a positive and a negative API test (`apps/api/test/permissions.e2e-spec.ts`).
- The isolation suite (`apps/api/test/tenant-isolation.e2e-spec.ts`) creates Org A and Org B and asserts that a token for A gets `404` for every B resource id on every `GET/PATCH/POST` route, and that lists never contain B rows.
- A rider token gets `403` on every `/org/*` and `/admin/*` route, and `/me/*` never returns another rider's rows.

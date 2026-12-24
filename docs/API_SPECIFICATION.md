# EndeshaPay — API Specification (v1)

Base URL: `/api/v1` · JSON only · Request/response contracts are the Zod schemas in [`packages/validation`](../packages/validation/src). This document is the readable index; the schemas are authoritative.

## 1. Conventions

| Topic | Convention |
|---|---|
| Auth | `Authorization: Bearer <accessToken>` |
| Tenant | `X-Organization-Id: <orgId>` on every `/org/*` request |
| Idempotency | `Idempotency-Key: <uuid>` accepted on `POST /me/payments` and `POST /org/payments` |
| Client type | `X-Client: mobile` → refresh token returned in the body instead of a cookie |
| Money | Strings with 2 decimals: `"1500.00"`. Never JSON numbers, to avoid float drift |
| Dates | Business dates `YYYY-MM-DD` (org TZ). Instants ISO-8601 UTC |
| Pagination | `?page=1&pageSize=25` (max 100) → `{ data: T[], meta: { page, pageSize, total } }` |
| Sorting | `?sort=submittedAt:desc` (whitelisted per endpoint) |
| Search | `?q=` (name, phone, registration, receipt, reference) |
| Errors | `{ "error": { "code": "PAYMENT_ALREADY_PROCESSED", "message": "…", "details": {…}, "requestId": "…" } }` |
| Status codes | 400 validation · 401 unauthenticated · 403 forbidden · 404 not found (also cross-tenant) · 409 conflict/state · 402 plan limit · 422 business rule · 429 rate limited |

### Error codes (selection)
`VALIDATION_FAILED`, `INVALID_CREDENTIALS`, `ACCOUNT_DISABLED`, `PASSWORD_CHANGE_REQUIRED`, `SESSION_REVOKED`, `ORG_SUSPENDED`, `NOT_FOUND`, `FORBIDDEN`, `PLAN_LIMIT_REACHED`, `PAYMENT_ALREADY_PROCESSED`, `DUPLICATE_REFERENCE`, `AMOUNT_EXCEEDS_LIMIT`, `RIDER_NOT_ELIGIBLE`, `RIDER_ALREADY_ASSIGNED`, `MOTORBIKE_NOT_ASSIGNABLE`, `OVERLAPPING_REQUEST`, `INVALID_TRANSITION`.

## 2. Auth — `/auth`

| Method | Path | Body | Result |
|---|---|---|---|
| POST | `/auth/register-owner` | `{ fullName, phone, email?, password, organizationName }` | `AuthResponse` (org created on trial) |
| POST | `/auth/login` | `{ identifier, password, app: "owner"\|"rider"\|"admin" }` | `AuthResponse`. `app` must match the account type, otherwise `INVALID_CREDENTIALS` |
| POST | `/auth/refresh` | cookie or `{ refreshToken }` | `AuthResponse` (rotated) |
| POST | `/auth/logout` | — | 204 |
| POST | `/auth/logout-all` | — | 204 |
| POST | `/auth/change-password` | `{ currentPassword, newPassword }` | 204, other sessions revoked |
| POST | `/auth/forgot-password` | `{ identifier }` | 202 always (no account enumeration) |
| POST | `/auth/reset-password` | `{ token, newPassword }` | 204 |
| GET | `/auth/me` | — | `{ user, memberships[{organization, role}], rider?{id, organizationId}, platformRole? }` |

`AuthResponse = { accessToken, expiresIn, refreshToken?, user, mustChangePassword }`

Refresh tokens rotate on every use. Presenting a token that was already rotated revokes every session from that sign-in (`REFRESH_REUSE_DETECTED`), except within 20 seconds of its rotation: that is treated as a lost response (the API restarted mid-request, the phone lost signal, two tabs refreshed together) and returns a fresh session instead.

## 3. Platform admin — `/admin` (PlatformGuard)

| Method | Path | Notes |
|---|---|---|
| GET | `/admin/dashboard` | Counts (orgs by status, owners, riders, motorbikes), new registrations (30 d series), MRR/ARR, revenue this month, renewals due (14 d), trials, expired |
| GET | `/admin/organizations` | `q, status, planId` filters. Fleet size, rider count, subscription |
| POST | `/admin/organizations` | `{ name, ownerFullName, ownerPhone, ownerEmail?, planId, billingCycle, trialDays? }` → returns a one-time owner password |
| GET | `/admin/organizations/:id` | Profile, owners, counts, subscription history. **No tenant records** |
| PATCH | `/admin/organizations/:id` | Name, contact |
| POST | `/admin/organizations/:id/status` | `{ status: ACTIVE\|SUSPENDED\|DEACTIVATED, reason }` |
| GET | `/admin/users` | `q, type (owner\|rider\|platform), status` |
| GET | `/admin/users/:id` | Profile + auth events (login history) |
| POST | `/admin/users/:id/status` | `{ status: ACTIVE\|DISABLED }`. Disabling revokes sessions |
| GET/POST/PATCH | `/admin/plans[/:id]` | Plan CRUD (deactivate, never delete in-use plans) |
| GET | `/admin/subscriptions` | `status, expiringWithinDays` |
| POST | `/admin/organizations/:id/subscriptions` | Assign/renew `{ planId, billingCycle, startsAt? }` |
| POST | `/admin/subscriptions/:id/payments` | Record a payment `{ amount, method, reference?, paidAt }` → extends the period |
| POST | `/admin/subscriptions/:id/cancel` | |
| GET/PUT | `/admin/settings` | `{ platformName, defaultCurrency, defaultCountry, defaultTimezone, maintenanceMode, maintenanceMessage, notifications{…} }` |
| GET | `/admin/audit-logs` | Platform-level actions (`organizationId = null` or admin actors) |
| GET | `/admin/auth-events` | `type, from, to` (suspicious activity: failed logins, refresh reuse) |
| GET | `/public/status` | Unauthenticated: maintenance mode + platform name |

## 4. Organisation — `/org` (TenantGuard)

### 4.1 Organisation and settings
| Method | Path | Perm |
|---|---|---|
| GET | `/org` | org.read (profile + settings + subscription + limits/usage) |
| PATCH | `/org` | org.update |
| PATCH | `/org/settings` | org.update |
| GET/POST/PATCH | `/org/leave-types[/:id]` | org.update for writes |

### 4.2 Dashboard
| GET | `/org/dashboard?date=` | KPIs (brief §B.1), 14-day collection trend, completion rate, recent payments, recent activity, pending leave/sick-off, maintenance alerts, expiring documents, onboarding checklist |

### 4.3 Riders
| Method | Path | Perm |
|---|---|---|
| GET | `/org/riders?q&status&assigned` | riders.read (each row has balance, current bike, today's status) |
| POST | `/org/riders` | riders.write → `{ rider, credentials: { phone, temporaryPassword } }` |
| GET | `/org/riders/:id` | riders.read (overview: balance, schedule, assignment, stats) |
| PATCH | `/org/riders/:id` | riders.write |
| POST | `/org/riders/:id/status` | riders.write `{ status, reason?, effectiveOn? }` |
| POST | `/org/riders/:id/reset-password` | riders.credentials → `{ temporaryPassword }` |
| GET | `/org/riders/:id/payments` · `/obligations` · `/attendance` · `/leave` · `/sick-offs` · `/incidents` · `/documents` · `/activity` | Profile tabs |
| POST | `/org/riders/:id/documents` | files.upload (multipart) |
| GET | `/org/riders/:id/calendar?month=YYYY-MM` | remittance.read. Payment calendar, see below |

### 4.4 Motorbikes
| GET | `/org/motorbikes?q&status` · POST `/org/motorbikes` · GET/PATCH `/org/motorbikes/:id` · POST `/org/motorbikes/:id/status` |
| GET | `/org/motorbikes/:id/assignments` · `/payments` · `/maintenance` · `/expenses` · `/incidents` · `/documents` · `/performance?from&to` |

### 4.5 Assignments
| Method | Path | Body |
|---|---|---|
| GET | `/org/assignments?active=true&riderId&motorbikeId` | |
| POST | `/org/assignments` | `{ riderId, motorbikeId, type, startsAt?, plannedEndAt?, notes?, replaceExisting?: boolean }`. With `replaceExisting`, the rider's current assignment is ended in the same transaction (reassignment) |
| POST | `/org/assignments/:id/end` | `{ reason, endsAt? }` |

### 4.6 Remittance
| Method | Path | Notes |
|---|---|---|
| GET | `/org/riders/:id/schedules` | History, active first |
| POST | `/org/riders/:id/schedules` | `{ frequency, amount, restDays?, weeklyDueDay?, customIntervalDays?, dueTime?, effectiveFrom }`. Ends the current schedule the day before `effectiveFrom` |
| GET | `/org/obligations?date&from&to&riderId&status` | |
| POST | `/org/obligations/:id/adjustments` | payments.adjust `{ type: WAIVER\|PENALTY\|CORRECTION_CREDIT\|CORRECTION_DEBIT, amount, reason }` |

### 4.7 Payments
| Method | Path | Perm | Notes |
|---|---|---|---|
| GET | `/org/payments?status&riderId&motorbikeId&method&from&to&q` | payments.read | Includes `duplicateReference: boolean` |
| GET | `/org/payments/summary?from&to` | payments.read | counts + sums per status |
| GET | `/org/payments/:id` | payments.read | + allocations, adjustments, disputes, audit trail |
| POST | `/org/payments` | payments.record | Owner-recorded, created APPROVED and allocated |
| POST | `/org/payments/:id/approve` | payments.approve | `{ note? }` → payment + allocations + receipt number |
| POST | `/org/payments/:id/reject` | payments.approve | `{ reason }` (min 3 chars) |
| POST | `/org/payments/bulk-approve` | payments.approve | `{ ids[] }` → per-id result. Each id runs in its own transaction |
| POST | `/org/payments/:id/uphold-rejection` | payments.approve | resolves an open dispute |
| POST | `/org/payments/:id/reverse` | payments.reverse | `{ reason }` |
| GET | `/org/payments/:id/receipt` | payments.read | `application/pdf` |

### 4.8 Attendance
| GET | `/org/attendance?date=` | Register: every non-terminated rider with status for the date (stored or suggested: rest day / leave / sick-off) |
| PUT | `/org/attendance` | `{ date, entries: [{ riderId, status, note? }] }` bulk upsert, corrections audited |
| GET | `/org/attendance/summary?from&to&riderId` | Present/absent/leave counts, attendance rate |

### 4.9 Leave and sick-off
| GET | `/org/leave?status` · POST `/org/leave/:id/approve` `{ note? }` · POST `/org/leave/:id/reject` `{ reason }` |
| GET | `/org/sick-offs?status` · POST `/:id/approve` · `/:id/reject` `{ reason }` · `/:id/request-clarification` `{ note }` · `/:id/record-return` `{ actualReturnDate }` |

### 4.10 Fleet operations
| `/org/maintenance/schedules` | GET, POST, PATCH `/:id` |
| `/org/maintenance/records` | GET, POST (creates the linked expense when cost > 0), PATCH `/:id` (status/downtime) |
| `/org/maintenance/records/:id/add-to-expenses` | POST. Books what a rider said they paid as an expense, once (409 if already booked, cancelled or zero) |
| `/org/maintenance/alerts` | GET: due/overdue by date or km |
| `/org/expenses` | GET, POST, POST `/:id/void` `{ reason }` |
| `/org/incidents` | GET, POST, PATCH `/:id` (status, action taken) |

### 4.11 Reports — `/org/reports/*?from&to&riderId&motorbikeId&branchId&status&format=json|csv|pdf`
| Report | Path |
|---|---|
| Collections by day/week/month | `/collections?groupBy=day\|week\|month` |
| Rider performance | `/rider-performance` (expected, collected, outstanding, completion %, on-time %) |
| Outstanding balances | `/outstanding` (as of `to`) |
| Payment approvals / rejections | `/payments` (status filter) |
| Expenses | `/expenses?groupBy=category\|motorbike` |
| Motorbike profitability | `/motorbike-profitability` (collections − expenses per bike) |
| Net operating income | `/net-income?groupBy=month` |
| Reconciliation | `/reconciliation` (cache vs Σ allocations; must be empty) |

### 4.12 Other
| `/org/notifications` | GET, POST `/:id/read`, POST `/read-all` |
| `/org/announcements` | GET, POST |
| `/org/audit-logs` | GET (audit.read) |
| `/org/files/:id/url` | GET → `{ url, expiresAt }` signed URL (5 min) |

## 5. Rider self-service — `/me` (RiderGuard)

| Method | Path | Notes |
|---|---|---|
| GET | `/me/dashboard` | `{ rider, motorbike, today: { due, approved, pending }, outstanding, credit, nextDeadline, recentActivity[], unreadNotifications }` |
| GET | `/me/obligations?from&to` | |
| GET | `/me/payments?status` | |
| GET | `/me/payments/suggestions` | `{ chips: [{ label: "Today", amount }, { label: "Today + balance", amount }, …], min, max, allowCustom }` |
| POST | `/me/payments` | `{ amount, method, transactionReference?, note?, paidOn? }` + `Idempotency-Key` → PENDING |
| POST | `/me/payments/:id/dispute` | `{ reason }` (only REJECTED, once) |
| GET | `/me/payments/:id/receipt` | PDF (APPROVED only) |
| GET | `/me/calendar?month=YYYY-MM` | Payment calendar for the signed-in rider (default: this month in the org time zone) |
| GET/POST | `/me/leave` · POST `/me/leave/:id/cancel` | Leave types listed by `GET /me/leave-types` |
| GET/POST | `/me/sick-offs` · POST `/me/sick-offs/:id/respond` `{ note }` (answer a clarification) |
| GET/POST | `/me/incidents` `{ type: ACCIDENT\|THEFT\|DAMAGE\|TRAFFIC_OFFENCE\|OTHER, severity, occurredAt, location?, description, costAmount?, attachmentFileIds≤6 }`. Rider and bike come from the session; managers are notified. 403 when the owner switched incidents off |
| GET/POST | `/me/maintenance` `{ type, status: COMPLETED\|SCHEDULED, title, serviceDate, odometerKm?, garage?, amountPaid?, description?, attachmentFileIds≤6 }`. Logged on the rider's current bike, never booked as an expense (see add-to-expenses). 403 when maintenance is switched off |
| GET/PATCH | `/me/profile` | |
| GET | `/me/notifications` · POST `/me/notifications/:id/read` · `/read-all` |
| GET | `/me/announcements` |
| POST | `/me/files` | Attachment upload for leave, sick-off, incidents and maintenance (multipart, field `file`; `purpose=sickoff\|leave\|incident\|maintenance`; sickoff stores it as MEDICAL) |
| GET | `/me/files/:id/url` | `FileUrl { url, expiresAt }`, a 5-minute signed URL. Only the rider's own files: their rider documents, profile photo, or attachments on their own leave/sick-off requests, incidents or maintenance reports. Any other id → 404. Access to MEDICAL files is audited (`file.medical_access`) |
| GET | `/me/leave-types` | Plain `LeaveTypeDto[]` (active types only, not paginated) |

## 6. Versioning

The URL is versioned (`/api/v1`). Additive changes (new fields, new endpoints) do not bump the version, and clients must ignore unknown fields. Breaking changes ship as `/api/v2` alongside v1 for at least 6 months, which matters for future installed mobile apps.

### Payment calendar

`GET /me/calendar` and `GET /org/riders/:id/calendar` return `{ month, today, hasTarget, days[], summary }`. Each day has `date`, `state`, `percent` (0–100, confirmed share of that day’s target, capped at 100), `due`, `paid` (approved), `pending` (sent, not yet confirmed), `offReason` (`rest` | `waived` | null), `waivedReason` and `isToday`.

| state | Meaning |
|---|---|
| `paid` | Confirmed payments cover the whole target |
| `partial` | Some of the target confirmed; `percent` says how much |
| `pending` | Nothing confirmed yet but money is waiting for the boss |
| `missed` | Past due, nothing paid or waiting |
| `due` | Due today, nothing paid yet |
| `off` | Rest day or waived (leave, sick-off, owner waiver) |
| `upcoming` | A future due day |
| `none` | No target that day (before the first schedule, or between weekly/custom due dates) |

`summary` gives `expected`, `collected`, `pending`, `daysPaid`, `daysPartial`, `daysMissed` and `daysOff` for the month. Only boss-confirmed money fills a day; pending money never counts towards `percent`.

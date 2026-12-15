# BodaManager — Product Requirements

> Status: v1.0 (MVP scope locked) · Market: Kenya first, East/Central Africa next · Currency: KES · Timezone default: Africa/Nairobi

## 1. Problem

A Kenyan bodaboda owner with 3–50 motorbikes runs the business from a notebook and an M-Pesa statement. Every evening, riders send the day's remittance ("target") by M-Pesa or cash. The owner has to:

- remember who is supposed to pay how much, and on which days;
- match M-Pesa messages to riders (names on statements often differ from rider names);
- carry forward shortfalls ("deni") and advances in their head;
- handle leave, sick days and breakdowns, which change what a rider owes;
- know when insurance, inspection and servicing are due;
- work out whether each bike actually makes money.

Disputes ("I sent it!" / "I never received it") are common and costly, because nothing is written down that both sides trust.

## 2. Product thesis

**A shared ledger both sides trust.** The rider declares what they sent, the owner confirms what they received, and the system keeps the balance. Everything else (attendance, leave, maintenance, reports) hangs off that ledger.

Three principles:

1. **A declaration is not a payment.** Only owner-approved money counts. Pending money is always shown as pending, everywhere.
2. **History is never rewritten.** Approved payments, allocations, assignments and adjustments are append-only. Corrections are new records that say who did them and why.
3. **Built for the rider's phone.** Riders use cheap Android phones on patchy data. Their app is small, fast, has big buttons and uses plain language.

## 3. Personas

| Persona | Description | Primary device | Core job |
|---|---|---|---|
| **Owner** (Mama Wanjiru, 6 bikes) | Owns bikes, employs riders, often has a day job | Phone + occasional laptop | "Who has paid today, who owes me, and is the business profitable?" |
| **Fleet manager** (future: owner's staff) | Runs a larger fleet or leasing business for an owner | Laptop | Approves payments and leave in bulk, keeps records clean |
| **Rider** (Kevo, 24) | Rides one assigned bike, pays a daily target | Entry-level Android, 2–3G | "What do I owe today, did my boss receive my money, can I take Friday off?" |
| **Platform admin** (BodaManager staff) | Runs the SaaS | Laptop | Onboard organisations, manage plans and subscriptions, keep the platform healthy |

## 4. The three products

These are three separate applications, each with its own URL, shell, navigation and visual density. They share one backend, one database and one design system.

| | Platform Admin | Owner | Rider |
|---|---|---|---|
| URL (prod) | `admin.bodamanager.co.ke` | `app.bodamanager.co.ke` | `rider.bodamanager.co.ke` |
| Layout | Dark sidebar, dense tables | Light sidebar, cards + tables, financial focus | Mobile app shell, bottom tab bar |
| Visual tone | Neutral "console" (charcoal + lime accent) | Brand olive/lime, gradient hero | Brand gradient header, oversized touch targets |
| Data scope | Platform aggregates; no tenant PII by default | One organisation | One rider's own records |

### 4.1 User journeys

**Owner: first day**
1. Signs up (name, phone, business name) → organisation created on a 14-day trial.
2. Onboarding checklist on the dashboard: add bike → add rider → assign → set remittance.
3. Adds a rider; the system creates the rider's login (phone + a one-time password the owner shares).
4. Assigns the rider to a bike and sets KES 500/day, Sunday rest day.
5. From then on the dashboard shows today's expected collections, which update as riders declare and the owner approves.

**Rider: daily loop**
1. Opens the app (stays signed in) → Home shows **Today: KES 500 due · KES 0 approved · Owes KES 200 from before**.
2. Sends M-Pesa to the owner, taps **I've paid** → picks KES 700 (suggested chip: "Today + balance"), method M-Pesa, pastes the code → **Submit**.
3. Sees a yellow **Waiting for confirmation** card.
4. The owner approves → the rider gets a notification, the card turns green, the balance goes to 0 and a receipt is available.

**Owner: evening loop**
1. Notification badge "3 payments to confirm".
2. The Payments → Pending queue lists each declaration with rider, bike, amount, method and reference. A duplicate M-Pesa reference is flagged.
3. Approves two and rejects one ("Not received on M-Pesa"). Totals update immediately.

**Platform admin: onboarding a SACCO**
1. Creates an organisation and its owner account (sends an activation link or OTP).
2. Assigns the "Fleet" plan (50 bikes) on annual billing and records the subscription payment.
3. Watches the trial-to-paid conversion and expiring subscriptions.

## 5. MVP scope

### 5.1 In scope (Release 1)

| Area | Capabilities |
|---|---|
| Auth | Phone or email + password login, refresh sessions, logout-all, password change, owner-initiated rider password reset, self-service reset token (delivered in-app/console in MVP; SMS later), account activation |
| Platform admin | Dashboard KPIs, organisations CRUD + status (activate/suspend/deactivate), owners list, plans CRUD, subscriptions (assign, renew, expire, record payment), users (activate/deactivate), platform settings incl. maintenance mode, audit log, auth events |
| Organisation | Profile, settings (timezone, currency, remittance policy, leave/sick-off waiver policy), leave types |
| Motorbikes | CRUD, statuses, profile tabs (overview, assignments, payments, maintenance, expenses, incidents, documents), insurance/inspection expiry tracking |
| Riders | CRUD, statuses, login provisioning, profile tabs (overview, payments, attendance, leave, documents, incidents, activity) |
| Assignments | Permanent/temporary, shared bikes, reassign/replace, end, full history |
| Remittance | Per-rider schedules: daily / weekly / custom interval, amount, rest days, due time, effective dates; schedule changes versioned |
| Obligations | Generated idempotently per schedule period; waived automatically for approved leave/sick-off where the policy says so |
| Payments | Rider declaration, owner-recorded payment, approve (FIFO allocation, receipt), reject (reason required), dispute, reverse (authorised, audited), partial/advance/overpayment, credit carry-forward, duplicate-reference guard |
| Adjustments | Waivers, penalties and corrections as immutable adjustment records |
| Attendance | Daily register (bulk mark), statuses, auto-fill from approved leave/sick-off and rest days, corrections audited |
| Leave | Rider applies, owner approves/rejects; leave types configurable; attachments |
| Sick-off | Rider reports, owner approves/rejects/requests clarification, records return; medical attachments are restricted |
| Maintenance | Schedules (km/days intervals), records with parts and labour, downtime, reminders |
| Expenses | Categorised, per-bike, receipt attachments, void (never delete) |
| Incidents | Record, track and resolve, per rider and per bike |
| Notifications | In-app inbox for owners and riders; delivery abstraction ready for SMS/WhatsApp |
| Announcements | Owner → all riders |
| Reports | Collections (daily/weekly/monthly), rider performance, outstanding balances, approvals/rejections, expenses, bike profitability, net operating income; filters; CSV + PDF export |
| Audit | Every state-changing action logged with actor, organisation, entity, before/after |

### 5.2 Explicitly out of scope (Release 1)

- M-Pesa Daraja (STK Push, C2B, auto-reconciliation): payments are declared and approved by hand only.
- SMS, WhatsApp and email delivery: in-app only, behind a channel abstraction.
- GPS tracking, geofenced attendance.
- Native mobile apps. The rider app ships as an installable PWA.
- Multi-branch reporting UI (branches exist in the schema; the UI comes later).
- Custom roles editor (roles are a fixed matrix in Release 1; see USER_ROLES_AND_PERMISSIONS.md).
- Online subscription billing. Admins record subscription payments by hand.

## 6. Business rules and assumptions

These are decisions where the brief was ambiguous. Each one is a single setting or code path so it can change later.

### 6.1 Remittance and obligations
- **R1.** A rider has at most one *active* remittance schedule at a time. Changing the amount ends the current schedule (`effectiveTo`) and starts a new one. Past obligations keep their original amount.
- **R2.** Daily schedule: one obligation per calendar day in the organisation's timezone, except configured rest days. Weekly: one obligation per week, due on the configured weekday. Custom: every *N* days from `effectiveFrom`.
- **R3.** Obligations are generated idempotently (unique on `scheduleId + periodStart`), lazily on read and by a daily job at 00:05 local time. They are never generated for future periods.
- **R4.** If the organisation policy `waiveOnApprovedLeave` / `waiveOnApprovedSickOff` is on (default: **leave = on, sick-off = on**), periods fully covered by approved leave or sick-off are created as `WAIVED` (amount retained for reporting, nothing owed). If leave is approved *after* the obligation exists, a `WAIVER` adjustment is created. The obligation is never edited.
- **R5.** No obligations are generated while a rider is `SUSPENDED`, `INACTIVE` or `TERMINATED`.
- **R6.** An obligation is tied to the rider, schedule, and the motorbike/assignment active at `periodStart`. This gives per-bike profitability.

### 6.2 Payments
- **P1.** Rider declarations are `PENDING` and never affect balances, collections or reports of collected money.
- **P2.** Approval is atomic and idempotent: a conditional update `WHERE status IN (PENDING, DISPUTED)` must affect exactly one row, otherwise the request fails with `409 PAYMENT_ALREADY_PROCESSED`.
- **P3.** Approved money is allocated **FIFO to the oldest open obligation** (by due date). Any remainder becomes **rider credit** (`payment.unallocatedAmount`), which is applied automatically to the next obligations as they are generated. This covers advances and overpayments.
- **P4.** Balance = Σ(effective due − settled) over open obligations − Σ(unallocated credit). A negative balance is shown as "Credit".
- **P5.** Declaration limits: amount > 0 and ≤ max(outstanding + 7 × daily rate, KES 50,000). Owners can disable custom amounts (chips only).
- **P6.** M-Pesa references are normalised (upper case, trimmed). Approving a payment whose reference is already on an approved payment in the same organisation is blocked (`409 DUPLICATE_REFERENCE`). Pending duplicates are flagged in the UI.
- **P7.** Reversal (owner only, reason required) sets the payment to `REVERSED`, marks its allocations reversed, creates a `REVERSAL` adjustment, and recomputes affected obligations. The original rows are kept.
- **P8.** A rider may dispute a rejected payment once, with a reason → `DISPUTED`. The owner either approves it (normal approval) or upholds the rejection.
- **P9.** Receipt numbers are sequential per organisation (`RCP-000123`) and assigned only on approval.
- **P10.** Owners may record a payment directly (e.g. cash handed over). It is created already `APPROVED`, with `source = OWNER_RECORDED`.

### 6.3 HR
- **H1.** Leave days are counted inclusively. Rest days inside a leave range are not deducted from leave balances.
- **H2.** Overlapping pending or approved leave/sick-off requests for the same rider are rejected.
- **H3.** Approving leave sets rider status `ON_LEAVE` for the period (a daily job restores `ACTIVE` afterwards), writes `APPROVED_LEAVE` attendance rows and applies waivers (R4).
- **H4.** Sick-off works the same way with `SICK_OFF`. Recording `actualReturnDate` closes it and restores `ACTIVE`.
- **H5.** Attendance is one row per rider per date. Re-marking updates it and audits the old value.

### 6.4 Fleet
- **F1.** A rider may have only one active assignment. A motorbike may have several (shared bikes).
- **F2.** Ending an assignment sets `endsAt`. Assignments are never deleted or re-pointed.
- **F3.** Motorbike status `UNASSIGNED` is maintained automatically when the last active assignment ends (only from `ACTIVE`). `SOLD`/`RETIRED` bikes cannot be assigned.
- **F4.** Expenses are voided with a reason, never deleted. A maintenance record with a cost creates a linked expense.

## 7. Non-functional requirements

| Area | Requirement |
|---|---|
| Performance | Rider app JS ≤ 200 KB gzip initial; Home usable in < 3 s on Moto G-class over 3G; API p95 < 300 ms for list endpoints at 10k riders |
| Availability | 99.5% monthly (MVP) |
| Security | OWASP ASVS L2 targets; tenant isolation enforced in backend; Argon2id passwords; rate-limited auth |
| Privacy | Kenya Data Protection Act 2019: purpose limitation, data minimisation, restricted medical data, access logging, data subject access/export on request |
| Accessibility | WCAG 2.1 AA contrast, 44 px minimum touch targets (rider 52 px), keyboard navigable admin/owner |
| Localisation | English at launch; copy kept in one place per app for Swahili later |
| Money | `Decimal(14,2)` throughout; no floats in arithmetic (integer cents in the domain layer) |

## 8. Success metrics

- Time-to-first-approved-payment for a new organisation < 1 day.
- ≥ 80% of expected obligations get a declaration within 24 h by week 4.
- Median owner approval latency < 6 h.
- Dispute rate < 2% of declarations.
- Trial → paid conversion ≥ 25%.

## 9. MVP definition of done

Every item in brief §15 must work end-to-end against the real API and database, with automated tests for the financial and isolation rules. See IMPLEMENTATION_ROADMAP.md for the phase-by-phase checklist.

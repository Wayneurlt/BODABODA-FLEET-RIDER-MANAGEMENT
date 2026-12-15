# BodaManager — Implementation Roadmap

Each phase ends with a gate: the checklist must be green (tests included) before the next phase is called done. A feature is finished only when its **API + validation + permissions + UI + tests** are all in place.

Legend: ✅ done · 🟡 in progress · ⬜ not started

## Phase 1: Architecture and planning ✅
- ✅ PRODUCT_REQUIREMENTS.md: scope, journeys, business rules R/P/H/F
- ✅ SYSTEM_ARCHITECTURE.md: modular monolith, tenancy, auth, money, jobs
- ✅ DATABASE_SCHEMA.md + `schema.prisma`
- ✅ API_SPECIFICATION.md
- ✅ USER_ROLES_AND_PERMISSIONS.md
- ✅ DESIGN_SYSTEM.md: tokens, components, three shells, validated chart palette
- ✅ This roadmap

## Phase 2: Design and front-end foundation
- Monorepo (npm workspaces), shared tsconfig
- `packages/ui` Nuxt layer: tokens, fonts, `Bm*` components, API client with refresh, auth store, formatters, middleware
- Owner shell + auth screens (login, register, forgot/reset, forced password change)
- Rider shell (gradient header, bottom tabs, PWA manifest) + login
- Admin console shell + login
- In-house SVG charts (bar, trend, segment, sparkline) with tooltip + table view
- **Gate:** all three apps build, every navigation item routes to a real page backed by the API (no placeholder pages)

## Phase 3: Backend foundation
- NestJS app: config validation, Prisma service, error filter, request id, structured logging, throttling, health
- Auth: register-owner, login (per app), refresh rotation + reuse detection, logout(-all), change/forgot/reset password
- Guards: JWT, platform, tenant, rider, permission
- Organisations, settings, leave types (defaults seeded on creation), counters
- Riders (+ login provisioning), motorbikes, assignments (invariants F1–F3)
- Audit service
- **Gate:** tenant isolation + permission e2e suites pass

## Phase 4: Financial management
- `shared/money.ts` (integer cents), `shared/allocation.ts` (FIFO engine), `shared/schedule.ts` (period planner): pure + unit-tested
- Remittance schedules (versioned), obligation generator (idempotent, waiver-aware)
- Rider declarations (idempotency key, limits), owner approve/reject/bulk-approve/record/reverse, disputes
- Credit carry-forward, adjustments, receipts (PDF), duplicate-reference guard
- Dashboards (owner, rider, admin) from live queries
- Reports: collections, rider performance, outstanding, payments, reconciliation (+ CSV/PDF)
- **Gate:** financial unit + e2e suites pass (approve twice → 409, concurrent approve → one wins, partial/advance/over, reversal restores balance, pending/rejected never affect balance)

## Phase 5: HR management
- Attendance register (bulk, suggestions from rest days/leave/sick-off), summary
- Leave types, requests, decisions, waivers, status transitions
- Sick-off with clarification loop and return recording; restricted medical files
- Rider documents, incidents
- **Gate:** leave/sick-off/attendance e2e suites pass

## Phase 6: Fleet operations
- Maintenance schedules + records (parts, labour, downtime, linked expense), alerts
- Expenses (void), insurance/inspection expiry alerts, motorbike profile tabs
- Expense, profitability and net-income reports
- Announcements
- **Gate:** profitability report reconciles with expense + collection totals in tests

## Phase 7: Quality and production readiness
- Postgres RLS hardening; audit table `REVOKE UPDATE, DELETE`
- Support access grant UI
- BullMQ job runner when `REDIS_URL` is set
- S3/GCS storage driver, malware scanning hook
- Playwright smoke journeys for the MVP definition of done (§15)
- Lighthouse budget for the rider PWA (perf ≥ 90 on Moto G4 / 3G profile)
- Dockerfiles, CI (lint, typecheck, unit, e2e with Postgres service), deployment manifests (Cloud Run / ECS)
- Backups (PITR) and restore drill; incident runbook; DPA 2019 data-subject request runbook

## Post-MVP backlog (designed for, not built)
- M-Pesa Daraja: C2B confirmation → auto-match to a pending declaration or auto-create `MPESA_C2B` payment; STK push from the rider app
- SMS (Africa's Talking) and WhatsApp Business Cloud channel adapters + templates; WhatsApp self-service ("balance", "pay 500")
- Flutter rider app on the same `/api/v1`
- Multi-branch UI, managers invitations, custom roles
- GPS attendance, geofencing
- Swahili localisation

## Risk register (live)
| # | Risk | Owner | Status |
|---|---|---|---|
| 1 | Cross-tenant leak | API lead | Isolation suite + RLS (P7) |
| 2 | Double approval | API lead | Conditional update + row locks (P4) |
| 3 | TZ off-by-one at midnight | API lead | `orgToday` helper + boundary tests |
| 4 | Rider app too heavy for low-end phones | FE lead | Bundle budget + Lighthouse CI |
| 5 | Owners not approving promptly → riders lose trust | Product | Pending badge everywhere, daily digest (SMS/WhatsApp later) |

# EndeshaPay

A multi-tenant SaaS for Kenyan bodaboda owners, fleet operators, leasing businesses and SACCOs. Owners manage bikes, riders, daily remittances, attendance, leave, maintenance and profitability. Riders declare payments and apply for leave from their phones. The platform team runs organisations and subscriptions.

It ships as three separate applications on one secure API:

| App | Who | Port (dev) | Path |
|---|---|---|---|
| **Owner dashboard** | Owners, fleet managers | 3000 | [`apps/owner`](apps/owner) |
| **Rider app** (mobile-first PWA) | Riders | 3002 | [`apps/rider`](apps/rider) |
| **Platform console** | EndeshaPay staff | 3003 | [`apps/admin`](apps/admin) |
| **REST API** (`/api/v1`) | All clients, future Flutter apps | 4000 | [`apps/api`](apps/api) |

## The core idea

A rider's payment declaration is **not** a payment. Riders declare what they sent, owners confirm what they received, and balances only move through **allocations** of owner-approved money against **obligations** generated from each rider's remittance schedule. History is never rewritten: corrections are new, audited records. See [PRODUCT_REQUIREMENTS.md §6](docs/PRODUCT_REQUIREMENTS.md#6-business-rules-and-assumptions).

## Documentation

| Document | Contents |
|---|---|
| [PRODUCT_REQUIREMENTS.md](docs/PRODUCT_REQUIREMENTS.md) | Personas, journeys, MVP scope, business rules |
| [SYSTEM_ARCHITECTURE.md](docs/SYSTEM_ARCHITECTURE.md) | Modular monolith, tenancy, auth, money, jobs, deployment |
| [DATABASE_SCHEMA.md](docs/DATABASE_SCHEMA.md) | Entity model, financial model, constraints, retention |
| [API_SPECIFICATION.md](docs/API_SPECIFICATION.md) | Every endpoint and its permission |
| [USER_ROLES_AND_PERMISSIONS.md](docs/USER_ROLES_AND_PERMISSIONS.md) | Roles, permission matrix, enforcement layers |
| [DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md) | Tokens, components, the three shells |
| [IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phases, gates, risks |

## Repository layout

```
apps/        api (NestJS) · owner · rider · admin (Nuxt 4)
packages/    database (Prisma) · shared (domain logic) · validation (Zod contracts) · ui (Nuxt layer) · config
docs/        planning documents
```

## Getting started

Prerequisites: Node 22 (see `.nvmrc`), npm 10, and a PostgreSQL 16 database: a hosted one such as [Neon](https://neon.tech), `docker compose up -d db`, or, with neither, `node tools/dev-db.mjs` (embedded Postgres on port 5433, data in `.dev-db/`). All configuration lives in one repo-root `.env`, read by both the API and Prisma; `.env.example` explains each value, including how to copy a Neon connection string.

```bash
npm install                      # also builds shared packages and generates the Prisma client
cp .env.example .env              # then set DATABASE_URL and the secrets
npm run env:secrets              # fresh secrets + phone-alert keys to paste into .env
npm run env:check                # what the API will do with your .env (never prints values)
npm run db:deploy                # apply migrations
npm run db:seed                  # demo data (development only)
npm run dev                      # API + three apps
```

Demo accounts are created by the seed (default password in `SEED_DEFAULT_PASSWORD`):

| App | Login |
|---|---|
| Platform console http://localhost:3003 | `admin@endeshapay.local` |
| Owner dashboard http://localhost:3000 | `+254700000001` |
| Rider app http://localhost:3002 | `+254711000001` … `+254711000006` |

## Testing

```bash
npm test            # unit tests: money, allocation, schedules, permissions, validation, API services
npm run test:e2e    # API end-to-end incl. tenant isolation (needs DATABASE_URL pointing at a disposable database)
npm run typecheck
```

## Deployment

See [deploy/README.md](deploy/README.md) (API container, static front-ends behind a CDN, same-origin `/api` routing, release steps). CI runs typecheck, unit tests, API e2e against Postgres, and builds on every push: [.github/workflows/ci.yml](.github/workflows/ci.yml).

## Tech stack

Nuxt 4 · Vue 3 · TypeScript · Tailwind CSS 4 · Pinia · NestJS 11 · Prisma 6 · PostgreSQL 16 · Zod 4. Major versions are pinned deliberately to well-established releases. Upgrade them one major at a time.

## Not in this release

M-Pesa Daraja, SMS and WhatsApp integrations are designed for (payment `source`, notification channel adapters) but intentionally not implemented. See the roadmap.

## Licence

MIT

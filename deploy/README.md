# Deployment

| Component | Artifact | Suggested target |
|---|---|---|
| API | `deploy/api.Dockerfile` container | Cloud Run / ECS Fargate (min 1 instance so cron jobs run; move jobs to BullMQ when scaling out) |
| Owner / Rider / Admin | `npm run build -w @bodamanager/<app>` → static files in `apps/<app>/.output/public` | Cloud Storage + Cloud CDN / S3 + CloudFront |
| Database | PostgreSQL 16 | Cloud SQL / RDS with PITR, ≥7-day retention, private IP |
| Files | Private bucket | GCS / S3 (`STORAGE_DRIVER=s3`) |

## Routing

Each front-end calls `/api/v1/*` on its **own origin** so the refresh cookie stays first-party. Configure the CDN/load balancer for each app domain:

```
app.bodamanager.co.ke/api/*    → API service
app.bodamanager.co.ke/*        → owner static bucket (SPA fallback to /index.html)
rider.bodamanager.co.ke/api/*  → API service
rider.bodamanager.co.ke/*      → rider static bucket (SPA fallback; do not cache sw.js)
admin.bodamanager.co.ke/api/*  → API service (consider IP allow-listing / IAP)
admin.bodamanager.co.ke/*      → admin static bucket
```

## Release steps

1. Build and push the API image (CI).
2. Apply migrations from a checkout of the release commit (CI job): `npm ci && npm run db:deploy` with the production `DATABASE_URL` and `DIRECT_URL` (the non-pooled host; Prisma Migrate can hang on a pooler). The API image cannot do this: it ships without the Prisma CLI or the root `package.json`.
3. Roll out the API.
4. Upload the static front-ends, then invalidate the CDN (`index.html`, `sw.js`, `manifest.webmanifest`).

## Secrets

Never bake secrets into images. Provide `DATABASE_URL`, `JWT_ACCESS_SECRET`, `FILE_URL_SIGNING_SECRET` and storage credentials from Secret Manager / SSM Parameter Store. Set `COOKIE_SECURE=true` in every non-local environment.

## Backups & data protection

- Enable PITR and run a quarterly restore drill into a scratch instance.
- Keep the database and bucket in a region whose cross-border transfer basis is documented under the Kenya Data Protection Act 2019 (s.48–50), and register as a data controller/processor with the ODPC.

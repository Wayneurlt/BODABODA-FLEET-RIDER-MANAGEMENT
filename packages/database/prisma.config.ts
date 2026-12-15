// Prisma CLI configuration (replaces the deprecated package.json#prisma key).
// With a config file Prisma no longer auto-loads .env, so load the repo-root .env here:
// one file configures both the API and migrations. Real environment variables win.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

const rootEnv = resolve(__dirname, '../../.env');
// Variables set by the caller (shell, CI, the e2e test setup), before .env is read.
const callerEnv = { ...process.env };
if (existsSync(rootEnv)) {
  process.loadEnvFile(rootEnv);
  Object.assign(process.env, callerEnv);
}

// DIRECT_URL is the non-pooled connection Prisma Migrate uses (Neon's -pooler host can hang it).
// A caller that supplies its own DATABASE_URL but no DIRECT_URL (CI, e2e) gets that database,
// never the direct host from .env; otherwise it falls back to DATABASE_URL.
if (!callerEnv.DIRECT_URL && (callerEnv.DATABASE_URL || !process.env.DIRECT_URL)) {
  process.env.DIRECT_URL = process.env.DATABASE_URL;
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
});

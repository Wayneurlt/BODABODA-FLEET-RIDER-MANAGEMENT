// Prisma CLI configuration (replaces the deprecated package.json#prisma key).
// With a config file Prisma no longer auto-loads .env, so load the repo-root .env here:
// one file configures both the API and migrations. Real environment variables win.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

const rootEnv = resolve(__dirname, '../../.env');
if (existsSync(rootEnv)) {
  const before = { ...process.env };
  process.loadEnvFile(rootEnv);
  Object.assign(process.env, before);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
});

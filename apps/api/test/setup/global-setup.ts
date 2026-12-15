/* eslint-disable no-console */
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createEmbeddedPg, type EmbeddedPg } from './pg';

const PORT = Number(process.env.E2E_PG_PORT ?? 54329);

/**
 * Starts a throwaway PostgreSQL (embedded-postgres), applies the real migrations with
 * `prisma migrate deploy`, and points the app at it. Set E2E_DATABASE_URL to use an existing
 * empty database instead (e.g. in CI with a Postgres service).
 */
export default async function globalSetup(): Promise<void> {
  let url = process.env.E2E_DATABASE_URL;
  if (!url) {
    // UTF8 explicitly: on Windows initdb otherwise defaults to WIN1252, unlike any real deployment.
    const dir = mkdtempSync(join(tmpdir(), 'bm-e2e-pg-'));
    const pg = createEmbeddedPg({ databaseDir: dir, user: 'postgres', password: 'postgres', port: PORT, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => undefined });
    await pg.initialise();
    await pg.start();
    await pg.createDatabase('bodamanager_e2e');
    (globalThis as { __BM_PG__?: EmbeddedPg }).__BM_PG__ = pg;
    url = `postgresql://postgres:postgres@localhost:${PORT}/bodamanager_e2e`;
  }

  const root = resolve(__dirname, '../../../..');
  const prismaBin = join(root, 'node_modules', 'prisma', 'build', 'index.js');
  execFileSync(process.execPath, [prismaBin, 'migrate', 'deploy', '--schema', join(root, 'packages/database/prisma/schema.prisma')], {
    // --schema skips packages/database/prisma.config.ts, so DIRECT_URL is set here too.
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: 'pipe',
  });

  Object.assign(process.env, {
    NODE_ENV: 'test',
    DATABASE_URL: url,
    JWT_ACCESS_SECRET: 'e2e-access-secret-0123456789',
    FILE_URL_SIGNING_SECRET: 'e2e-file-secret',
    STORAGE_LOCAL_DIR: mkdtempSync(join(tmpdir(), 'bm-e2e-files-')),
    JOBS_ENABLED: 'false',
    THROTTLE_DISABLED: 'true',
    CORS_ORIGINS: 'http://localhost:3000',
  });
}

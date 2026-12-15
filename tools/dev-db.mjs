// Local PostgreSQL for development on machines without Docker or a Postgres install.
// Uses the embedded-postgres binaries already installed for the API's e2e tests.
// Data persists in ./.dev-db. Keep this process running while you develop.
//
//   node tools/dev-db.mjs            → postgresql://bodamanager:bodamanager@localhost:5433/bodamanager
//
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

const require = createRequire(join(fileURLToPath(new URL('..', import.meta.url)), 'apps/api/package.json'));
const mod = require('embedded-postgres');
const EmbeddedPostgres = mod.default ?? mod;

const root = fileURLToPath(new URL('..', import.meta.url));
const databaseDir = join(root, '.dev-db');
const port = Number(process.env.DEV_PG_PORT ?? 5433);
const fresh = !existsSync(join(databaseDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir,
  user: 'bodamanager',
  password: 'bodamanager',
  port,
  persistent: true,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog: () => undefined,
});

if (fresh) await pg.initialise();
await pg.start();
if (fresh) await pg.createDatabase('bodamanager');
console.log(`Dev Postgres ready: postgresql://bodamanager:bodamanager@localhost:${port}/bodamanager`);

const stop = async () => {
  await pg.stop();
  process.exit(0);
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => undefined, 1 << 30);

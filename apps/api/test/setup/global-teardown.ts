import type { EmbeddedPg } from './pg';

export default async function globalTeardown(): Promise<void> {
  const pg = (globalThis as { __BM_PG__?: EmbeddedPg }).__BM_PG__;
  if (pg) await pg.stop();
}

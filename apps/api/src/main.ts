import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap';
import { env } from './config/env';

async function main(): Promise<void> {
  const config = env(); // fail fast on bad configuration
  const app = await createApp();
  await app.listen(config.PORT);
  new Logger('Bootstrap').log(`BodaManager API listening on :${config.PORT} (/api/v1, ${config.NODE_ENV})`);
}

main().catch((err: unknown) => {
  // eslint-disable-next-line no-console
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

/**
 * Checks an environment against the API's rules and says what it will do. Never prints a value.
 *
 *   npm run env:check                     the repo-root .env (as the API sees it in development)
 *   npm run env:check -- --production     the same values, held to the production rules
 *   npm run env:check -- --file path/.env one specific file instead
 *
 * In the API image (no ts-node): node apps/api/dist/config/env-check.js
 * Exit code 1 when the API would refuse to start.
 */
import { existsSync, readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { parseEnv } from 'node:util';
import { DOTENV_FILES, ENV_KEYS, checkEnv, envSchema, loadDotEnvOnce } from './env';

// npm runs workspace scripts from apps/api; paths are relative to where the command was typed.
const cwd = process.env.INIT_CWD ?? process.cwd();

function main(): number {
  const args = process.argv.slice(2);
  const fileArg = args.indexOf('--file');
  const production = args.includes('--production');
  const source: NodeJS.ProcessEnv = { ...process.env };

  let from: string;
  if (fileArg >= 0) {
    const file = resolve(cwd, args[fileArg + 1] ?? '');
    if (!args[fileArg + 1] || !existsSync(file)) {
      console.error(`No such file: ${args[fileArg + 1] ?? '(missing path after --file)'}`);
      return 2;
    }
    // The file wins over the calling shell here: the point is to check that file.
    Object.assign(source, parseEnv(readFileSync(file, 'utf8')));
    from = relative(cwd, file) || file;
  } else {
    loadDotEnvOnce();
    Object.assign(source, process.env);
    const files = DOTENV_FILES.filter(existsSync).map((f) => relative(cwd, f));
    from = files.length ? `${files.join(' + ')} and the shell` : 'the shell (no .env file found)';
  }
  if (production) source.NODE_ENV = 'production';

  const has = (k: string) => (source[k] ?? '').trim() !== '';
  console.log(`Checking ${from}${production ? ', with production rules' : ''}\n`);
  const width = Math.max(...ENV_KEYS.map((k) => k.length));
  const hasDefault = (k: (typeof ENV_KEYS)[number]) => envSchema.shape[k].safeParse(undefined).data !== undefined;
  for (const k of ENV_KEYS) console.log(`  ${k.padEnd(width)}  ${has(k) ? 'set' : hasDefault(k) ? '-  (default)' : '-  (not set)'}`);

  const result = checkEnv(source);
  if (!result.ok) {
    console.log(`\nThe API would not start:\n${result.problems.map((p) => `  ✗ ${p}`).join('\n')}`);
    return 1;
  }

  const e = result.env;
  const host = (() => {
    try {
      return new URL(e.DATABASE_URL).hostname;
    } catch {
      return '';
    }
  })();
  const notes = [
    `Mode          ${e.NODE_ENV}, port ${e.PORT}`,
    `Database      ${host.includes('neon.tech') ? `Neon, ${host.split('.')[0].endsWith('-pooler') ? 'pooled' : 'direct'} connection` : host || 'unknown host'}` +
      `; migrations use ${e.DIRECT_URL ? 'DIRECT_URL' : 'DATABASE_URL'}`,
    `Sign-in       access ${e.JWT_ACCESS_TTL_SECONDS / 60} min, stay signed in ${e.REFRESH_TOKEN_TTL_DAYS} days, cookies ${e.COOKIE_SECURE ? 'HTTPS only' : 'also over plain HTTP'}`,
    `Files         ${e.STORAGE_DRIVER}, ${e.STORAGE_LOCAL_DIR}`,
    `Jobs          ${e.JOBS_ENABLED ? 'on (reminders, summaries, daily amounts)' : 'off'}`,
    `Phone alerts  ${e.VAPID_PUBLIC_KEY ? 'on' : 'off (VAPID keys not set; in-app notifications still work)'}`,
  ];
  const warnings: string[] = [];
  if (e.NODE_ENV !== 'production' && !has('FILE_URL_SIGNING_SECRET')) warnings.push('FILE_URL_SIGNING_SECRET is the public default: fine on this machine only');
  if (host.includes('-pooler') && !e.DIRECT_URL) warnings.push('DATABASE_URL is a Neon pooler without DIRECT_URL: migrations can hang');
  if (e.NODE_ENV === 'production' && !e.VAPID_PUBLIC_KEY) warnings.push('Phone alerts are off in production');

  console.log(`\nOK. The API will start with:\n${notes.map((n) => `  ${n}`).join('\n')}`);
  if (warnings.length) console.log(`\nWorth a look:\n${warnings.map((w) => `  ! ${w}`).join('\n')}`);
  return 0;
}

process.exitCode = main();

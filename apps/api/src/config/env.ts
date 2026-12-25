import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

/**
 * Every setting the API reads, checked once at boot. `.env.example` documents each one (a unit test
 * keeps the two in step). Run `npm run env:check` to see what a given environment would do.
 */

/** Values the repo itself publishes: fine on a laptop, never in production. */
const DEV_FILE_SECRET = 'dev-file-signing-secret';
const isPlaceholder = (s: string): boolean => s.startsWith('change-me') || s === DEV_FILE_SECRET;
/** Production secrets: what `npm run env:secrets` makes is 64 characters; anything under 32 is guessable. */
const PROD_SECRET_MIN = 32;

const bool = z
  .enum(['true', 'false', '1', '0'], { error: 'use true or false' })
  .optional()
  .transform((v) => v === 'true' || v === '1');

const required = (what: string) =>
  z.string({ error: (i) => (i.input === undefined ? `is required (${what})` : undefined) });

const postgresUrl = z.string().regex(/^postgres(ql)?:\/\/\S+$/, 'must be a postgresql:// connection string');

/** Base64url length in bytes, or -1 when the text is not base64url. */
const b64uBytes = (s: string): number => (/^[A-Za-z0-9_-]+$/.test(s) ? Buffer.from(s, 'base64url').length : -1);

const isOrigin = (o: string): boolean => {
  try {
    const u = new URL(o);
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.origin === o;
  } catch {
    return false;
  }
};

/** A web app's address, like https://app.example.com (no path, no trailing slash). */
const appUrl = (fallback: string) => z.string().refine(isOrigin, 'must be an address like https://app.example.com (no path, no trailing slash)').default(fallback);

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORS_ORIGINS: z
    .string()
    .default('')
    .refine(
      (v) => v.split(',').map((o) => o.trim()).filter(Boolean).every(isOrigin),
      'must be comma-separated origins like https://app.example.com (no path, no trailing slash)',
    ),
  DATABASE_URL: required('the Postgres connection string').pipe(postgresUrl),
  // Read by Prisma Migrate only (packages/database/prisma.config.ts); checked here so a typo shows at boot.
  DIRECT_URL: postgresUrl.optional(),
  JWT_ACCESS_SECRET: required('generate one with npm run env:secrets').min(16, 'must be at least 16 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  COOKIE_SECURE: bool,
  STORAGE_DRIVER: z.enum(['local'], { error: 'only "local" is supported for now' }).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  FILE_URL_SIGNING_SECRET: z.string().min(8, 'must be at least 8 characters').default(DEV_FILE_SECRET),
  JOBS_ENABLED: z
    .enum(['true', 'false'], { error: 'use true or false' })
    .default('true')
    .transform((v) => v === 'true'),
  // Planned: BullMQ queues when set (docs/SYSTEM_ARCHITECTURE.md). Nothing reads it yet.
  REDIS_URL: z.string().regex(/^rediss?:\/\/\S+$/, 'must be a redis:// URL').optional(),
  SEED_ADMIN_EMAIL: z.email('must be an e-mail address').default('admin@endeshapay.local'),
  SEED_DEFAULT_PASSWORD: z.string().min(8, 'must be at least 8 characters').default('Boda2026!'),
  // Web Push (phone notifications). Unset = push off; in-app notifications still work.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z
    .string()
    .regex(/^(mailto:\S+@\S+|https:\/\/\S+)$/, 'must be a mailto: address or an https:// URL')
    .default('https://endeshapay.com'),
  // Where links in texts and e-mails point (reset links, "get the app").
  OWNER_APP_URL: appUrl('https://app.endeshapay.com'),
  RIDER_APP_URL: appUrl('https://rider.endeshapay.com'),
  ADMIN_APP_URL: appUrl('https://admin.endeshapay.com'),
  // SMS through SMS Leopard (used when both are set). Dashboard → API keys.
  SMSLEOPARD_API_KEY: z.string().optional(),
  SMSLEOPARD_API_SECRET: z.string().optional(),
  // The approved sender name; SMS_TEST is their shared sender until yours is approved.
  SMSLEOPARD_SENDER_ID: z.string().regex(/^[A-Za-z0-9_ .-]{1,11}$/, 'must be the sender ID shown in SMS Leopard (up to 11 letters or digits)').default('SMS_TEST'),
  // Or SMS through textbee (sends from your own Android phone). No key = no texts; everything else works.
  TEXTBEE_API_KEY: z.string().optional(),
  // Which phone sends, when the account has more than one. Blank = textbee's default device.
  TEXTBEE_DEVICE_ID: z.string().regex(/^[A-Za-z0-9_-]+$/, 'must be the device id from the textbee dashboard').optional(),
  // Change only when you host textbee yourself; must end in /api/v1.
  TEXTBEE_BASE_URL: z.string().regex(/^https?:\/\/\S+\/api\/v1$/, 'must be an http(s) URL ending in /api/v1').default('https://api.textbee.dev/api/v1'),
  // E-mail through Resend. No key = no e-mail.
  RESEND_API_KEY: z.string().regex(/^re_\S+$/, 'must be a Resend API key (starts with re_)').optional(),
  // The sender: the domain must be verified in Resend.
  MAIL_FROM: z
    .string()
    .regex(/^([^<>]+<[^<>\s]+@[^<>\s]+>|[^<>\s]+@[^<>\s]+)$/, 'must be an address like EndeshaPay <no-reply@endeshapay.com>')
    .default('EndeshaPay <no-reply@endeshapay.com>'),
  MAIL_REPLY_TO: z.email('must be an e-mail address').optional(),
  // Owners pay for EndeshaPay online through Paystack. No key = no online payment (the admin records payments by hand).
  PAYSTACK_SECRET_KEY: z.string().regex(/^sk_(test|live)_\S+$/, 'must be a Paystack secret key (starts with sk_test_ or sk_live_)').optional(),
});

export type Env = z.infer<typeof envSchema>;

/**
 * Rules across settings. Run on whatever parsed, even when other settings failed, so one pass
 * lists every problem. A setting that failed to parse is missing here and its rules are skipped.
 */
function crossChecks(e: Partial<Env>, problem: (key: string, message: string) => void): void {
  if (!!e.VAPID_PUBLIC_KEY !== !!e.VAPID_PRIVATE_KEY) {
    problem(e.VAPID_PUBLIC_KEY ? 'VAPID_PRIVATE_KEY' : 'VAPID_PUBLIC_KEY', 'set both VAPID keys, or neither to leave push off');
  }
  if (!!e.SMSLEOPARD_API_KEY !== !!e.SMSLEOPARD_API_SECRET) {
    problem(e.SMSLEOPARD_API_KEY ? 'SMSLEOPARD_API_SECRET' : 'SMSLEOPARD_API_KEY', 'set both the SMS Leopard API key and secret, or neither');
  }
  if (e.VAPID_PUBLIC_KEY) {
    const pub = e.VAPID_PUBLIC_KEY;
    if (b64uBytes(pub) !== 65 || Buffer.from(pub, 'base64url')[0] !== 4) {
      problem('VAPID_PUBLIC_KEY', 'must be a P-256 public key in base64url (87 characters); make a pair with npm run env:secrets');
    }
  }
  if (e.VAPID_PRIVATE_KEY && b64uBytes(e.VAPID_PRIVATE_KEY) !== 32) {
    problem('VAPID_PRIVATE_KEY', 'must be a P-256 private key in base64url (43 characters); make a pair with npm run env:secrets');
  }

  if (e.NODE_ENV !== 'production') return;
  // Production only: refuse anything that would make sessions or file links forgeable.
  const secrets = [
    ['JWT_ACCESS_SECRET', e.JWT_ACCESS_SECRET],
    ['FILE_URL_SIGNING_SECRET', e.FILE_URL_SIGNING_SECRET],
  ] as const;
  for (const [key, value] of secrets) {
    if (value === undefined) continue;
    if (value === DEV_FILE_SECRET) problem(key, 'is not set (the public dev default would be used); generate one with npm run env:secrets');
    else if (isPlaceholder(value)) problem(key, 'is still the example value; generate one with npm run env:secrets');
    else if (value.length < PROD_SECRET_MIN) problem(key, `must be at least ${PROD_SECRET_MIN} characters in production`);
  }
  if (e.JWT_ACCESS_SECRET !== undefined && e.JWT_ACCESS_SECRET === e.FILE_URL_SIGNING_SECRET) {
    problem('FILE_URL_SIGNING_SECRET', 'must differ from JWT_ACCESS_SECRET');
  }
  if (e.COOKIE_SECURE === false) problem('COOKIE_SECURE', 'must be true in production (sign-in cookies over HTTPS only)');
}

/** Names of every setting the schema knows. */
export const ENV_KEYS = Object.keys(envSchema.shape) as (keyof Env)[];

export type EnvCheck = { ok: true; env: Env } | { ok: false; problems: string[] };

/**
 * Validate a set of variables without touching process.env. An empty value (`KEY=`) counts as
 * unset, so a blank line in a template means "use the default". Problems name the setting and
 * the rule, never the value: they end up in logs.
 */
export function checkEnv(source: NodeJS.ProcessEnv): EnvCheck {
  const input = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v.trim() !== ''));
  const parsed = envSchema.safeParse(input);
  const problems = parsed.success ? [] : parsed.error.issues.map((i) => `${i.path.join('.') || 'environment'}: ${i.message}`);
  // On failure, check the settings that did parse one by one so the cross-setting rules still run.
  const values: Partial<Env> = parsed.success
    ? parsed.data
    : Object.fromEntries(ENV_KEYS.map((k) => [k, envSchema.shape[k].safeParse(input[k]).data]).filter(([, v]) => v !== undefined));
  crossChecks(values, (key, message) => problems.push(`${key}: ${message}`));
  return problems.length || !parsed.success ? { ok: false, problems } : { ok: true, env: parsed.data };
}

let cached: Env | null = null;
let fileLoaded = false;

/** The .env files read in development, in order (later ones override earlier ones). */
export const DOTENV_FILES = [resolve(__dirname, '../../../../.env'), resolve(__dirname, '../../.env')];

/**
 * Local development convenience: load the repo-root .env, then apps/api/.env, when present.
 * Variables already set in the real environment always win; tests and production never
 * depend on the file (production config comes from the platform's secret store).
 */
export function loadDotEnvOnce(): void {
  if (fileLoaded || process.env.NODE_ENV === 'test') return;
  fileLoaded = true;
  const before = { ...process.env };
  for (const file of DOTENV_FILES) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  Object.assign(process.env, before);
}

/** Parse and validate process.env once. Throws a readable error at boot when misconfigured. */
export function env(): Env {
  if (cached) return cached;
  loadDotEnvOnce();
  const result = checkEnv(process.env);
  if (!result.ok) {
    const lines = result.problems.map((p) => `  - ${p}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}\nSee .env.example; check a setup with: npm run env:check`);
  }
  cached = result.env;
  return cached;
}

/** Test helper: forget the cached env so tests can change process.env. */
export function resetEnvCache(): void {
  cached = null;
}

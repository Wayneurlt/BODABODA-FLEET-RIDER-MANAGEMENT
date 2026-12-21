import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';

const bool = z
  .enum(['true', 'false', '1', '0'])
  .optional()
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().default(4000),
  CORS_ORIGINS: z.string().default(''),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_ACCESS_SECRET: z.string().min(16, 'JWT_ACCESS_SECRET must be at least 16 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().min(60).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).default(30),
  COOKIE_SECURE: bool,
  STORAGE_DRIVER: z.enum(['local']).default('local'),
  STORAGE_LOCAL_DIR: z.string().default('./storage'),
  FILE_URL_SIGNING_SECRET: z.string().min(8).default('dev-file-signing-secret'),
  JOBS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
  REDIS_URL: z.string().optional(),
  SEED_ADMIN_EMAIL: z.string().default('admin@endeshapay.local'),
  SEED_DEFAULT_PASSWORD: z.string().default('Boda2026!'),
  // Web Push (phone notifications). Unset = push off; in-app notifications still work.
  VAPID_PUBLIC_KEY: z.string().optional(),
  VAPID_PRIVATE_KEY: z.string().optional(),
  VAPID_SUBJECT: z.string().default('https://endeshapay.com'),
});

export type Env = z.infer<typeof envSchema>;

let cached: Env | null = null;
let fileLoaded = false;

/**
 * Local development convenience: load apps/api/.env (Node's built-in loader) when present.
 * Variables already set in the real environment always win; tests and production never
 * depend on the file (production config comes from the platform's secret store).
 */
function loadDotEnvOnce(): void {
  if (fileLoaded || process.env.NODE_ENV === 'test') return;
  fileLoaded = true;
  const before = { ...process.env };
  // Repo-root .env is the canonical file; apps/api/.env (if present) overrides it.
  for (const file of [resolve(__dirname, '../../../../.env'), resolve(__dirname, '../../.env')]) {
    if (existsSync(file)) process.loadEnvFile(file);
  }
  Object.assign(process.env, before);
}

/** Parse and validate process.env once. Throws a readable error at boot when misconfigured. */
export function env(): Env {
  if (cached) return cached;
  loadDotEnvOnce();
  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const lines = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
    throw new Error(`Invalid environment configuration:\n${lines}`);
  }
  if (parsed.data.NODE_ENV === 'production' && parsed.data.JWT_ACCESS_SECRET.startsWith('change-me')) {
    throw new Error('JWT_ACCESS_SECRET must be changed in production');
  }
  cached = parsed.data;
  return cached;
}

/** Test helper: forget the cached env so tests can change process.env. */
export function resetEnvCache(): void {
  cached = null;
}

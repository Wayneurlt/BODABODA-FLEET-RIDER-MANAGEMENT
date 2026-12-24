import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { generateVapidKeys } from '../modules/push/web-push';
import { ENV_KEYS, checkEnv, type EnvCheck } from './env';

const ROOT = resolve(__dirname, '../../../..');
const s64 = (c: string) => c.repeat(64);

const dev = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', JWT_ACCESS_SECRET: 'local-secret-0123456789' };
const prod = {
  NODE_ENV: 'production',
  DATABASE_URL: 'postgresql://u:p@ep-x-pooler.eu-central-1.aws.neon.tech/neondb?sslmode=require',
  JWT_ACCESS_SECRET: s64('a'),
  FILE_URL_SIGNING_SECRET: s64('b'),
  COOKIE_SECURE: 'true',
};
const problems = (r: EnvCheck) => (r.ok ? [] : r.problems);

describe('checkEnv', () => {
  it('accepts a minimal development setup and fills in defaults', () => {
    const r = checkEnv(dev);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.env).toMatchObject({ NODE_ENV: 'development', PORT: 4000, JOBS_ENABLED: true, COOKIE_SECURE: false, STORAGE_DRIVER: 'local' });
  });

  it('reports every problem at once, by name', () => {
    expect(problems(checkEnv({ PORT: 'abc', JOBS_ENABLED: 'yes' }))).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^DATABASE_URL: is required/),
        expect.stringMatching(/^JWT_ACCESS_SECRET: is required/),
        expect.stringMatching(/^PORT:/),
        'JOBS_ENABLED: use true or false',
      ]),
    );
  });

  it('treats KEY= as unset, so blank template lines mean "use the default"', () => {
    const r = checkEnv({ ...dev, PORT: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: ' ', DIRECT_URL: '' });
    expect(r.ok).toBe(true);
  });

  it('rejects malformed URLs and origins', () => {
    const p = problems(checkEnv({ ...dev, DATABASE_URL: 'mysql://x', DIRECT_URL: 'neon.tech', CORS_ORIGINS: 'http://localhost:3000,https://app.example.com/' }));
    expect(p).toEqual(
      expect.arrayContaining([
        'DATABASE_URL: must be a postgresql:// connection string',
        'DIRECT_URL: must be a postgresql:// connection string',
        expect.stringMatching(/^CORS_ORIGINS:/),
      ]),
    );
    expect(checkEnv({ ...dev, CORS_ORIGINS: 'http://localhost:3000, https://app.example.com' }).ok).toBe(true);
  });

  it('only says STORAGE_DRIVER=s3 is not supported yet', () => {
    expect(problems(checkEnv({ ...dev, STORAGE_DRIVER: 's3' }))).toEqual(['STORAGE_DRIVER: only "local" is supported for now']);
  });

  describe('VAPID keys', () => {
    const pair = generateVapidKeys();
    it('accept a generated pair', () => {
      expect(checkEnv({ ...dev, VAPID_PUBLIC_KEY: pair.publicKey, VAPID_PRIVATE_KEY: pair.privateKey }).ok).toBe(true);
    });
    it('must come as a pair', () => {
      expect(problems(checkEnv({ ...dev, VAPID_PUBLIC_KEY: pair.publicKey }))).toEqual(['VAPID_PRIVATE_KEY: set both VAPID keys, or neither to leave push off']);
    });
    it('catch swapped or truncated keys', () => {
      const p = problems(checkEnv({ ...dev, VAPID_PUBLIC_KEY: pair.privateKey, VAPID_PRIVATE_KEY: pair.publicKey.slice(0, 40) }));
      expect(p).toEqual([expect.stringMatching(/^VAPID_PUBLIC_KEY: must be a P-256 public key/), expect.stringMatching(/^VAPID_PRIVATE_KEY: must be a P-256 private key/)]);
    });
    it('need a mailto: or https:// subject', () => {
      expect(problems(checkEnv({ ...dev, VAPID_SUBJECT: 'ops@example.com' }))).toEqual([expect.stringMatching(/^VAPID_SUBJECT:/)]);
      expect(checkEnv({ ...dev, VAPID_SUBJECT: 'mailto:ops@example.com' }).ok).toBe(true);
    });
  });

  describe('production', () => {
    it('accepts a proper setup', () => {
      expect(checkEnv(prod)).toMatchObject({ ok: true });
    });

    it('refuses example secrets, an unset file-signing secret and plain-HTTP cookies', () => {
      const p = problems(checkEnv({ ...prod, JWT_ACCESS_SECRET: 'change-me-to-a-long-random-string', FILE_URL_SIGNING_SECRET: undefined, COOKIE_SECURE: 'false' }));
      expect(p).toEqual([
        'JWT_ACCESS_SECRET: is still the example value; generate one with npm run env:secrets',
        'FILE_URL_SIGNING_SECRET: is not set (the public dev default would be used); generate one with npm run env:secrets',
        'COOKIE_SECURE: must be true in production (sign-in cookies over HTTPS only)',
      ]);
    });

    it('still lists the production problems when a required setting is missing', () => {
      expect(problems(checkEnv({ NODE_ENV: 'production', DATABASE_URL: prod.DATABASE_URL }))).toEqual([
        'JWT_ACCESS_SECRET: is required (generate one with npm run env:secrets)',
        'FILE_URL_SIGNING_SECRET: is not set (the public dev default would be used); generate one with npm run env:secrets',
        'COOKIE_SECURE: must be true in production (sign-in cookies over HTTPS only)',
      ]);
    });

    it('refuses short or shared secrets', () => {
      expect(problems(checkEnv({ ...prod, JWT_ACCESS_SECRET: 'short-but-16-chars!' }))).toEqual(['JWT_ACCESS_SECRET: must be at least 32 characters in production']);
      expect(problems(checkEnv({ ...prod, FILE_URL_SIGNING_SECRET: prod.JWT_ACCESS_SECRET }))).toEqual(['FILE_URL_SIGNING_SECRET: must differ from JWT_ACCESS_SECRET']);
    });

    it('never repeats a value in a problem (problems go to logs)', () => {
      const leaky = { ...prod, JWT_ACCESS_SECRET: 'Sup3rSecretButShort!', DATABASE_URL: 'mysql://admin:hunter22@db.example.com/x', VAPID_PRIVATE_KEY: 'hunter22hunter22' };
      const text = problems(checkEnv(leaky)).join('\n');
      expect(text).not.toBe('');
      for (const value of ['Sup3rSecretButShort!', 'hunter22', 'db.example.com']) expect(text).not.toContain(value);
    });
  });
});

describe('env templates stay in step with the code', () => {
  /** Names the API and Prisma read straight from process.env, outside the schema. */
  function processEnvReads(): Set<string> {
    const found = new Set<string>();
    const scan = (path: string) => {
      if (statSync(path).isDirectory()) return readdirSync(path).forEach((f) => scan(join(path, f)));
      if (!/\.ts$/.test(path) || /\.spec\.ts$/.test(path)) return;
      for (const m of readFileSync(path, 'utf8').matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) found.add(m[1]);
    };
    [join(ROOT, 'apps/api/src'), join(ROOT, 'packages/database/prisma.config.ts'), join(ROOT, 'packages/ui/nuxt.config.ts')].forEach(scan);
    return found;
  }
  const documented = (file: string) => new Set([...readFileSync(join(ROOT, file), 'utf8').matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]));

  it('.env.example documents every setting', () => {
    // THROTTLE_DISABLED only matters with NODE_ENV=test (the e2e suite sets it); npm sets INIT_CWD.
    const notSettings = ['THROTTLE_DISABLED', 'INIT_CWD'];
    const needed = new Set([...ENV_KEYS, ...processEnvReads()].filter((k) => !notSettings.includes(k)));
    const doc = documented('.env.example');
    expect([...needed].filter((k) => !doc.has(k))).toEqual([]);
  });

  it('the server template has everything production needs', () => {
    const doc = documented('deploy/contabo/env.example');
    const needed = ['DATABASE_URL', 'DIRECT_URL', 'JWT_ACCESS_SECRET', 'FILE_URL_SIGNING_SECRET', 'CORS_ORIGINS', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT'];
    expect(needed.filter((k) => !doc.has(k))).toEqual([]);
  });
});

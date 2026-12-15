import { ArgumentsHost, HttpException, HttpStatus } from '@nestjs/common';
import { AppException } from '../common/errors';
import { GlobalExceptionFilter } from '../common/exception.filter';
import { ClockService } from '../common/prisma.service';
import { resetEnvCache } from '../config/env';
import { toCsv } from './documents';
import { FilesService, sniffMime } from './files.service';
import { sickOffRange } from './ledger.service';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('sickOffRange', () => {
  it('covers start up to the day before the expected return', () => {
    expect(sickOffRange({ startDate: d('2026-03-02'), expectedReturnDate: d('2026-03-05'), actualReturnDate: null, status: 'APPROVED' })).toEqual(['2026-03-02', '2026-03-04']);
  });
  it('uses the actual return date once closed', () => {
    expect(sickOffRange({ startDate: d('2026-03-02'), expectedReturnDate: d('2026-03-09'), actualReturnDate: d('2026-03-04'), status: 'CLOSED' })).toEqual(['2026-03-02', '2026-03-03']);
  });
  it('never ends before it starts', () => {
    expect(sickOffRange({ startDate: d('2026-03-02'), expectedReturnDate: d('2026-03-02'), actualReturnDate: null, status: 'APPROVED' })).toEqual(['2026-03-02', '2026-03-02']);
  });
});

describe('toCsv', () => {
  it('quotes separators, adds a BOM and neutralises formulas but not negative numbers', () => {
    const csv = toCsv(
      [
        { key: 'a', label: 'Name' },
        { key: 'b', label: 'Amount' },
      ],
      [
        { a: '=HYPERLINK("x")', b: '-150.00' },
        { a: 'Otieno, Brian', b: null },
      ],
    );
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.slice(1).trim().split('\r\n');
    expect(lines[0]).toBe('Name,Amount');
    expect(lines[1]).toBe(`"'=HYPERLINK(""x"")",-150.00`);
    expect(lines[2]).toBe('"Otieno, Brian",');
  });
});

describe('sniffMime', () => {
  it('recognises allowed types by content, not by name', () => {
    expect(sniffMime(Buffer.from([0xff, 0xd8, 0xff, 0xe0]))?.mime).toBe('image/jpeg');
    expect(sniffMime(Buffer.from('%PDF-1.7 ...'))?.mime).toBe('application/pdf');
    expect(sniffMime(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))?.mime).toBe('image/png');
    expect(sniffMime(Buffer.from('<script>alert(1)</script>'))).toBeNull();
    expect(sniffMime(Buffer.from('MZ\x90\x00'))).toBeNull();
  });
});

describe('signed file URLs', () => {
  process.env.DATABASE_URL ??= 'postgresql://unused';
  process.env.JWT_ACCESS_SECRET ??= 'unit-test-secret-0123456789';
  process.env.FILE_URL_SIGNING_SECRET = 'unit-file-secret';
  resetEnvCache();
  const clock = new ClockService();
  const files = new FilesService({ storedFile: { findFirst: async () => null } } as never, clock, {} as never);

  it('expire after their TTL and reject tampering (as 404)', async () => {
    clock.set(new Date('2026-06-01T10:00:00Z'));
    const { url, expiresAt } = files.sign('file_1', 300);
    expect(expiresAt).toBe('2026-06-01T10:05:00.000Z');
    const token = url.split('/').pop()!;
    const [payload, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ f: 'file_2', e: Date.parse(expiresAt) })).toString('base64url');
    await expect(files.resolveSigned(`${forged}.${sig}`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    clock.set(new Date('2026-06-01T10:06:00Z'));
    await expect(files.resolveSigned(`${payload}.${sig}`)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});

describe('GlobalExceptionFilter', () => {
  const run = (exception: unknown) => {
    const out: { status?: number; body?: unknown } = {};
    const res = {
      status(s: number) {
        out.status = s;
        return this;
      },
      json(b: unknown) {
        out.body = b;
        return this;
      },
      headersSent: false,
    };
    const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => ({ requestId: 'req-1', method: 'GET', url: '/x' }) }) } as unknown as ArgumentsHost;
    new GlobalExceptionFilter().catch(exception, host);
    return out as { status: number; body: { error: { code: string; message: string; details?: unknown; requestId?: string } } };
  };

  it('renders AppException with code, details and request id', () => {
    const out = run(new AppException('VALIDATION_FAILED', 'Bad', HttpStatus.BAD_REQUEST, { fields: { phone: 'Invalid' } }));
    expect(out.status).toBe(400);
    expect(out.body).toEqual({ error: { code: 'VALIDATION_FAILED', message: 'Bad', details: { fields: { phone: 'Invalid' } }, requestId: 'req-1' } });
  });

  it('maps rate limiting and hides internal errors', () => {
    expect(run(new HttpException('Too Many Requests', 429)).body.error.code).toBe('RATE_LIMITED');
    const internal = run(new Error('db password is hunter2'));
    expect(internal.status).toBe(500);
    expect(internal.body.error.code).toBe('INTERNAL_ERROR');
    expect(internal.body.error.message).not.toContain('hunter2');
  });
});

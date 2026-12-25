import { describe, expect, it } from 'vitest';
import {
  createAssignmentSchema,
  createRiderSchema,
  createScheduleSchema,
  declarePaymentSchema,
  applyLeaveSchema,
  fieldErrors,
  registerOwnerSchema,
} from '../src';

describe('declarePaymentSchema', () => {
  it('normalises amount and reference', () => {
    const v = declarePaymentSchema.parse({ amount: '500', method: 'MPESA', transactionReference: ' sgk7h2lq4p ' });
    expect(v.amount).toBe('500.00');
    expect(v.transactionReference).toBe('SGK7H2LQ4P');
  });

  it('rejects zero, negative and malformed amounts', () => {
    for (const amount of ['0', '-5', 'abc', '10.555']) {
      expect(declarePaymentSchema.safeParse({ amount, method: 'CASH' }).success).toBe(false);
    }
  });

  it('rejects implausible M-Pesa codes but allows none', () => {
    expect(declarePaymentSchema.safeParse({ amount: 100, method: 'MPESA', transactionReference: 'abc' }).success).toBe(false);
    expect(declarePaymentSchema.safeParse({ amount: 100, method: 'MPESA' }).success).toBe(true);
  });
});

describe('createScheduleSchema', () => {
  it('requires a due day for weekly schedules', () => {
    const r = createScheduleSchema.safeParse({ frequency: 'WEEKLY', amount: '3500', effectiveFrom: '2026-03-02' });
    expect(r.success).toBe(false);
    if (!r.success) expect(fieldErrors(r.error).weeklyDueDay).toBeDefined();
  });

  it('accepts a daily schedule with a Sunday rest day', () => {
    const v = createScheduleSchema.parse({ frequency: 'DAILY', amount: 500, restDays: [0], effectiveFrom: '2026-03-02' });
    expect(v).toMatchObject({ amount: '500.00', dueTime: '21:00', restDays: [0] });
  });
});

describe('people & fleet', () => {
  it('normalises rider phone numbers', () => {
    const v = createRiderSchema.parse({
      fullName: 'Kevin Otieno',
      phone: '0712 345 678',
      nationalId: '30123456',
      emergencyContactName: 'Mary Otieno',
      emergencyContactPhone: '0722000111',
      employedOn: '2026-01-05',
    });
    expect(v.phone).toBe('+254712345678');
    expect(v.createLogin).toBe(true);
  });

  it('requires a planned end for temporary assignments', () => {
    expect(createAssignmentSchema.safeParse({ riderId: 'r', motorbikeId: 'm', type: 'TEMPORARY' }).success).toBe(false);
  });

  it('rejects leave that ends before it starts', () => {
    const r = applyLeaveSchema.safeParse({ leaveTypeId: 'x', startDate: '2026-03-05', endDate: '2026-03-04', reason: 'Family' });
    expect(r.success).toBe(false);
  });

  it('enforces the password policy on registration', () => {
    const base = { fullName: 'Grace W', phone: '0712345678', organizationName: 'Grace Bodas' };
    expect(registerOwnerSchema.safeParse({ ...base, password: 'short1' }).success).toBe(false);
    expect(registerOwnerSchema.safeParse({ ...base, password: 'longenough' }).success).toBe(false);
    expect(registerOwnerSchema.safeParse({ ...base, password: 'longenough1' }).success).toBe(true);
  });
});

describe('password reset', () => {
  it('takes the e-mailed link, or a phone/e-mail with the 6-digit texted code', async () => {
    const { resetPasswordSchema } = await import('../src');
    expect(resetPasswordSchema.safeParse({ token: 'x'.repeat(43), newPassword: 'NewPass2026' }).success).toBe(true);
    expect(resetPasswordSchema.safeParse({ identifier: '0712345678', code: '012345', newPassword: 'NewPass2026' }).success).toBe(true);

    const short = resetPasswordSchema.safeParse({ token: 'abc', newPassword: 'NewPass2026' });
    expect(short.success ? {} : fieldErrors(short.error)).toHaveProperty('token');
    const noCode = resetPasswordSchema.safeParse({ identifier: '0712345678', code: '12345', newPassword: 'NewPass2026' });
    expect(noCode.success ? {} : fieldErrors(noCode.error)).toHaveProperty('code');
    const nothing = resetPasswordSchema.safeParse({ newPassword: 'NewPass2026' });
    expect(nothing.success ? {} : Object.keys(fieldErrors(nothing.error)).sort()).toEqual(['code', 'identifier']);
  });
});

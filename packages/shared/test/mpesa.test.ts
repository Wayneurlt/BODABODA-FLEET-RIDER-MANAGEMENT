import { describe, expect, it } from 'vitest';
import { parseMpesaMessage } from '../src/mpesa';

describe('parseMpesaMessage', () => {
  it('reads a send-money confirmation', () => {
    const m = parseMpesaMessage(
      'SGK7H2LQ4P Confirmed. Ksh500.00 sent to JOHN DOE 0712345678 on 21/12/26 at 8:15 PM. New M-PESA balance is Ksh1,200.00. Transaction cost, Ksh7.00.',
    );
    expect(m).toEqual({ code: 'SGK7H2LQ4P', amount: '500', date: '2026-12-21' });
  });

  it('reads till and paybill messages with thousands', () => {
    expect(parseMpesaMessage('TLM1AB2C3D Confirmed. Ksh1,250.50 paid to BODA SHOP. on 3/1/27 at 9:02 AM.')).toEqual({
      code: 'TLM1AB2C3D',
      amount: '1250.5',
      date: '2027-01-03',
    });
    expect(parseMpesaMessage('tlm1ab2c3d confirmed. Ksh 800 sent to KCB for account 55 on 1/2/2027').code).toBe('TLM1AB2C3D');
  });

  it('accepts just the code', () => {
    expect(parseMpesaMessage('  SGK7H2LQ4P ')).toEqual({ code: 'SGK7H2LQ4P', amount: null, date: null });
  });

  it('returns nothing for unrelated text', () => {
    expect(parseMpesaMessage('hello boss')).toEqual({ code: null, amount: null, date: null });
    expect(parseMpesaMessage('')).toEqual({ code: null, amount: null, date: null });
  });
});

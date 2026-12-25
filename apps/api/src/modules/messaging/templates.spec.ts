import { email, localPhone, sms } from './templates';

const GSM = /^[A-Za-z0-9 @£$¥\n\r_!"#%&'()*+,\-./:;<=>?]*$/;

describe('message wording', () => {
  it('reset codes and reminders fit one plain SMS', () => {
    for (const text of [sms.resetCode('012345', 15), sms.paymentReminder({ amount: 'KES 1,500', dueTime: '21:00' }), sms.test()]) {
      expect(text.length).toBeLessThanOrEqual(160);
      expect(text).toMatch(GSM);
    }
  });

  it('a rider login text keeps to plain characters whatever the business is called', () => {
    const text = sms.riderLogin({
      riderName: 'Wanjirū “Shiru” Kamau',
      orgName: 'Kamau’s Boda Boda Fleet & Sons of Nairobi Limited 🏍️',
      appUrl: 'https://rider.endeshapay.com',
      phone: '+254712345678',
      password: 'abcDEF23',
    });
    expect(text).toMatch(GSM);
    expect(text).toContain('https://rider.endeshapay.com/get?phone=0712345678');
    expect(text).toContain('Phone: 0712345678 Password: abcDEF23');
    expect(text.length).toBeLessThanOrEqual(200);
  });

  it('e-mails escape what people typed', () => {
    const m = email.welcome({ name: '<b>Owner</b>', orgName: 'A & B <script>', url: 'https://app.endeshapay.com' });
    expect(m.html).not.toContain('<script>');
    expect(m.html).toContain('A &amp; B &lt;script&gt;');
    expect(m.text).toContain('https://app.endeshapay.com');
  });

  it('shows Kenyan numbers the way riders know them', () => {
    expect(localPhone('+254712345678')).toBe('0712345678');
    expect(localPhone('+256712345678')).toBe('+256712345678');
  });
});

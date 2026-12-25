import { SmsLeopardSms } from './providers';

/** What SMS Leopard's docs show it answering. */
const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('SMS Leopard', () => {
  const realFetch = global.fetch;
  let calls: Array<{ url: string; init: RequestInit }>;
  const answer = (res: Response) => {
    global.fetch = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} });
      return res;
    }) as typeof fetch;
  };
  beforeEach(() => (calls = []));
  afterAll(() => (global.fetch = realFetch));

  const leopard = new SmsLeopardSms('key123', 'secret456', 'SMS_Leopard');

  it('sends with Basic auth, the sender ID and the number without its plus', async () => {
    answer(reply(201, { success: true, message: 'Sent to 1/1. Cost KES 0.90', recipients: [{ id: 'eb46', cost: 0.9, number: '+254712345678', status: 'queued' }] }));
    await expect(leopard.send('+254712345678', 'Hello')).resolves.toEqual({ providerMessageId: 'eb46' });
    expect(calls[0]!.url).toBe('https://api.smsleopard.com/v1/sms/send');
    const headers = calls[0]!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Basic ${Buffer.from('key123:secret456').toString('base64')}`);
    expect(JSON.parse(String(calls[0]!.init.body))).toEqual({ source: 'SMS_Leopard', message: 'Hello', destination: [{ number: '254712345678' }] });
  });

  it('a recipient that was not queued is a failure, with the reason', async () => {
    answer(reply(400, { success: false, message: 'no valid recipients', recipients: [{ id: 'x', number: '254', status: 'invalid_phone' }] }));
    await expect(leopard.send('+254712345678', 'Hello')).rejects.toThrow('smsleopard did not send it: invalid phone');
    answer(reply(201, { success: true, recipients: [{ id: 'y', status: 'in_denylist' }] }));
    await expect(leopard.send('+254712345678', 'Hello')).rejects.toThrow('in denylist');
  });

  it('reports rate limits and bad keys readably', async () => {
    answer(reply(429, { error_code: 'too_many_requests', error_message: 'Too many server requests', status_code: 429 }));
    await expect(leopard.send('+254712345678', 'Hello')).rejects.toThrow('smsleopard answered 429: Too many server requests');
    answer(new Response('Unauthorized', { status: 401 }));
    await expect(leopard.send('+254712345678', 'Hello')).rejects.toThrow('smsleopard answered 401');
  });

  it('reads the credit left in KES', async () => {
    answer(reply(200, { balance: 1190.67, conversion_rate: 0.009208, converted_balance: 10.96, currency: 'USD' }));
    await expect(leopard.balance()).resolves.toBe(1190.67);
    expect(calls[0]!.url).toBe('https://api.smsleopard.com/v1/balance');
  });
});

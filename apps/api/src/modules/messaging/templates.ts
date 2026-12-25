/**
 * The words of every text and e-mail. Texts stay plain GSM characters (no emoji, no curly quotes)
 * and short: one SMS is 160 characters and longer ones cost more.
 */
import type { EmailMessage } from './providers';

/** +254712345678 → 0712345678: how riders know their own number. */
export const localPhone = (e164: string): string => (e164.startsWith('+254') ? `0${e164.slice(4)}` : e164);

const firstName = (full: string): string => full.trim().split(/\s+/)[0] || full;
/** Business names are free text: keep texts within one SMS and GSM-safe. */
const plain = (s: string, max: number): string => {
  const t = s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[^\x20-\x7E]/g, '').trim();
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}.` : t;
};

export const sms = {
  resetCode: (code: string, minutes: number) =>
    `EndeshaPay: your password reset code is ${code}. It works for ${minutes} minutes. Never share it with anyone.`,

  riderLogin: (v: { riderName: string; orgName: string; appUrl: string; phone: string; password: string }) =>
    `Hi ${plain(firstName(v.riderName), 20)}, ${plain(v.orgName, 30)} added you to EndeshaPay. ` +
    `Get the app: ${v.appUrl}/get?phone=${localPhone(v.phone)} ` +
    `Phone: ${localPhone(v.phone)} Password: ${v.password}`,

  paymentReminder: (v: { amount: string; dueTime: string }) =>
    `EndeshaPay: ${v.amount} is due by ${v.dueTime} today. When you have paid your boss, tap "I've paid" in the app.`,

  test: () => `EndeshaPay test: if you can read this, texts are working.`,
};

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/** One plain, readable layout for every e-mail: works in Gmail, Outlook and phone mail apps. */
function layout(v: { heading: string; paragraphs: string[]; button?: { label: string; url: string }; footer: string }): string {
  const p = (t: string) => `<p style="margin:0 0 16px;font-size:16px;line-height:1.5;color:#1f2937">${esc(t)}</p>`;
  const button = v.button
    ? `<p style="margin:24px 0"><a href="${esc(v.button.url)}" style="display:inline-block;background:#15803d;color:#ffffff;text-decoration:none;font-weight:700;font-size:16px;padding:14px 22px;border-radius:10px">${esc(v.button.label)}</a></p>` +
      `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#6b7280">Or copy this link into your browser:<br><span style="word-break:break-all">${esc(v.button.url)}</span></p>`
    : '';
  return (
    `<!doctype html><html><body style="margin:0;padding:24px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">` +
    `<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;padding:28px">` +
    `<p style="margin:0 0 20px;font-size:18px;font-weight:800;color:#15803d">EndeshaPay</p>` +
    `<h1 style="margin:0 0 16px;font-size:22px;line-height:1.3;color:#111827">${esc(v.heading)}</h1>` +
    v.paragraphs.map(p).join('') +
    button +
    `<p style="margin:24px 0 0;font-size:13px;line-height:1.5;color:#6b7280">${esc(v.footer)}</p>` +
    `</div></body></html>`
  );
}

type Email = Omit<EmailMessage, 'to'>;

export const email = {
  resetLink: (v: { name: string; url: string; minutes: number }): Email => ({
    subject: 'Reset your EndeshaPay password',
    text:
      `Hi ${firstName(v.name)},\n\nSomeone asked to reset the password for your EndeshaPay account. ` +
      `To choose a new password, open this link within ${v.minutes} minutes:\n\n${v.url}\n\n` +
      `If you did not ask for this, ignore this e-mail: your password stays the same.`,
    html: layout({
      heading: 'Reset your password',
      paragraphs: [`Hi ${firstName(v.name)},`, `Someone asked to reset the password for your EndeshaPay account. The link works for ${v.minutes} minutes.`],
      button: { label: 'Choose a new password', url: v.url },
      footer: 'If you did not ask for this, ignore this e-mail: your password stays the same.',
    }),
  }),

  welcome: (v: { name: string; orgName: string; url: string }): Email => ({
    subject: `Welcome to EndeshaPay, ${firstName(v.name)}`,
    text:
      `Hi ${firstName(v.name)},\n\n${v.orgName} is set up on EndeshaPay. Next: add your bikes and riders, ` +
      `then send each rider the app so they can tell you when they have paid.\n\nOpen EndeshaPay: ${v.url}\n\n` +
      `Sign in with your phone number or this e-mail address.`,
    html: layout({
      heading: `Welcome, ${firstName(v.name)}`,
      paragraphs: [
        `${v.orgName} is set up on EndeshaPay.`,
        'Next: add your bikes and riders, then send each rider the app so they can tell you when they have paid.',
      ],
      button: { label: 'Open EndeshaPay', url: v.url },
      footer: 'Sign in with your phone number or this e-mail address.',
    }),
  }),

  test: (): Email => ({
    subject: 'EndeshaPay test e-mail',
    text: 'If you can read this, e-mails from EndeshaPay are working.',
    html: layout({ heading: 'E-mails are working', paragraphs: ['If you can read this, e-mails from EndeshaPay are working.'], footer: 'Sent from the EndeshaPay admin console.' }),
  }),
};

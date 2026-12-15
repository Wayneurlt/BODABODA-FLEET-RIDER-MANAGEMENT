// DEV-ONLY preview API for the Rider app and Platform console, used until the real
// NestJS API (apps/api) is running. It mirrors the /api/v1 contract in
// packages/shared/src/api-types.ts with in-memory data. Any password works.
//   Rider login: 0711 000 001      Admin login: admin@bodamanager.local
// Never deploy this. Start with:  node tools/preview-api/server.mjs   (port 4200)
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.PREVIEW_API_PORT ?? 4200);
const TZ = 'Africa/Nairobi';
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const at = (d, h = 9, m = 0) => new Date(`${d}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00+03:00`).toISOString();
const money = (n) => Number(n).toFixed(2);
const uid = (p) => `${p}_${randomUUID().slice(0, 8)}`;
const T = today();
const page = (rows, q) => {
  const p = Math.max(1, Number(q.get('page') ?? 1)); const size = Math.min(100, Number(q.get('pageSize') ?? 25));
  return { data: rows.slice((p - 1) * size, p * size), meta: { page: p, pageSize: size, total: rows.length } };
};

// ── people ───────────────────────────────────────────────
const users = {
  rider: { id: 'usr_rider', fullName: 'Kevin Otieno', email: null, phone: '+254711000001', platformRole: null, mustChangePassword: false },
  admin: { id: 'usr_admin', fullName: 'Amina Hassan', email: 'admin@bodamanager.local', phone: null, platformRole: 'SUPER_ADMIN', mustChangePassword: false },
};
const tokens = new Map(); // accessToken → user key

// ── rider world ──────────────────────────────────────────
const bike = { id: 'mb_1', registrationNumber: 'KMFA 214B', make: 'Bajaj', model: 'Boxer BM150' };
const riderRef = { id: 'rd_1', fullName: 'Kevin Otieno', riderCode: 'R-0001', photoUrl: null };
const schedule = { id: 'sch_1', frequency: 'DAILY', amount: '500.00', restDays: [0], weeklyDueDay: null, customIntervalDays: null, dueTime: '21:00', effectiveFrom: addDays(T, -60), effectiveTo: null, notes: null, active: true, createdAt: at(addDays(T, -60)) };
const payments = [];
const mkPayment = (daysAgo, amount, status, extra = {}) => ({
  id: uid('pay'), rider: riderRef, motorbike: bike, amount: money(amount), method: 'MPESA',
  transactionReference: `S${randomUUID().replace(/-/g, '').slice(0, 9).toUpperCase()}`, note: null,
  paidOn: addDays(T, -daysAgo), status, source: 'RIDER_DECLARATION', submittedAt: at(addDays(T, -daysAgo), 20, 15),
  reviewedAt: status === 'PENDING' ? null : at(addDays(T, -daysAgo), 21, 40), reviewedByName: status === 'PENDING' ? null : 'Grace Kariuki',
  rejectionReason: null, receiptNumber: status === 'APPROVED' ? `RCP-${String(200 - daysAgo).padStart(6, '0')}` : null,
  unallocatedAmount: '0.00', duplicateReference: false, ...extra,
});
for (let d = 14; d >= 1; d--) {
  if (new Date(`${addDays(T, -d)}T12:00:00Z`).getUTCDay() === 0) continue;
  if (d === 6) payments.push(mkPayment(d, 500, 'REJECTED', { rejectionReason: 'Not received on M-Pesa. Please check the number you sent to.' }));
  else if (d === 3) payments.push(mkPayment(d, 300, 'APPROVED'));
  else payments.push(mkPayment(d, 500, 'APPROVED'));
}
payments.push(mkPayment(0, 300, 'PENDING'));
payments.reverse();

const leaveTypes = [
  ['ANNUAL', 'Annual leave'], ['SICK', 'Sick leave'], ['EMERGENCY', 'Emergency leave'], ['COMPASSIONATE', 'Compassionate leave'], ['UNPAID', 'Unpaid leave'],
].map(([code, name], i) => ({ id: `lt_${i}`, code, name, description: null, waivesRemittance: code !== 'UNPAID', maxDaysPerYear: code === 'ANNUAL' ? 21 : null, requiresDocument: code === 'SICK', isActive: true }));
const leave = [{
  id: uid('lv'), rider: riderRef, leaveType: { id: 'lt_0', name: 'Annual leave', code: 'ANNUAL' }, startDate: addDays(T, 9), endDate: addDays(T, 11), days: 3,
  reason: 'Going home to Kisumu for a family wedding.', status: 'PENDING', decidedByName: null, decidedAt: null, decisionNote: null, createdAt: at(addDays(T, -1), 18), attachments: [],
}, {
  id: uid('lv'), rider: riderRef, leaveType: { id: 'lt_2', name: 'Emergency leave', code: 'EMERGENCY' }, startDate: addDays(T, -40), endDate: addDays(T, -39), days: 2,
  reason: 'Child was unwell.', status: 'APPROVED', decidedByName: 'Grace Kariuki', decidedAt: at(addDays(T, -41), 19), decisionNote: 'Get well soon to the little one.', createdAt: at(addDays(T, -41), 8), attachments: [],
}];
const sickOffs = [];
const notifications = [
  { id: uid('n'), type: 'PAYMENT_APPROVED', title: 'Payment confirmed', body: 'KES 500 for yesterday was confirmed. Receipt ready.', entityType: 'Payment', entityId: payments[1]?.id ?? null, readAt: null, createdAt: at(addDays(T, -1), 21, 40) },
  { id: uid('n'), type: 'PAYMENT_REJECTED', title: 'Payment not accepted', body: 'KES 500 was not accepted: Not received on M-Pesa.', entityType: 'Payment', entityId: null, readAt: at(addDays(T, -5)), createdAt: at(addDays(T, -6), 21, 50) },
  { id: uid('n'), type: 'ANNOUNCEMENT', title: 'Service day on Saturday', body: 'All bikes to Kahawa garage by 8am for oil change.', entityType: 'Announcement', entityId: 'an_1', readAt: null, createdAt: at(addDays(T, -2), 10) },
];
const announcements = [{ id: 'an_1', title: 'Service day on Saturday', body: 'All bikes to the Kahawa West garage by 8:00 am for an oil change. Remittance for Saturday is waived.', publishedAt: at(addDays(T, -2), 10), createdByName: 'Grace Kariuki' }];
const profile = {
  id: 'rd_1', riderCode: 'R-0001', fullName: 'Kevin Otieno', phone: '+254711000001', email: null, nationalIdMasked: '•••• 5678', dateOfBirth: '1999-04-12',
  emergencyContactName: 'Mary Otieno', emergencyContactPhone: '+254722000111', emergencyContactRelation: 'Mother', residentialArea: 'Githurai 45',
  employedOn: addDays(T, -200), status: 'ACTIVE', licenceNumber: 'DL-4471920', licenceExpiry: addDays(T, 400), motorbike: bike, schedule,
  organizationName: 'Kariuki Boda Ventures', documents: [],
};
// Ledger: 500/day working days for 14 days; approved payments settle FIFO.
function riderLedger() {
  let dues = 0;
  for (let d = 14; d >= 0; d--) if (new Date(`${addDays(T, -d)}T12:00:00Z`).getUTCDay() !== 0) dues += 500;
  const approved = payments.filter((p) => p.status === 'APPROVED').reduce((s, p) => s + Number(p.amount), 0);
  const pending = payments.filter((p) => p.status === 'PENDING').reduce((s, p) => s + Number(p.amount), 0);
  const approvedToday = payments.filter((p) => p.status === 'APPROVED' && p.reviewedAt?.startsWith(T)).reduce((s, p) => s + Number(p.amount), 0);
  const net = dues - approved;
  return { outstanding: Math.max(0, net), credit: Math.max(0, -net), net, pending, approvedToday };
}

// ── admin world ──────────────────────────────────────────
const plans = [
  ['STARTER', 'Starter', 1500, 10, 15], ['GROWTH', 'Growth', 3500, 30, 40], ['FLEET', 'Fleet', 7500, null, null],
].map(([code, name, price, mb, rd], i) => ({ id: `plan_${code.toLowerCase()}`, code, name, description: `${mb ?? 'Unlimited'} motorbikes`, monthlyPrice: money(price), annualPrice: money(price * 10), currency: 'KES', maxMotorbikes: mb, maxRiders: rd, trialDays: 14, isActive: true, sortOrder: i, activeSubscriptions: [6, 4, 2][i] }));
const ORG_SEED = [
  ['Kariuki Boda Ventures', 'Grace Kariuki', 'ACTIVE', 'GROWTH', 7, 6, -120], ['Mombasa Riders Co.', 'Hassan Ali', 'ACTIVE', 'STARTER', 3, 3, -80],
  ['Kisumu Lakeside Fleet', 'Achieng Odhiambo', 'TRIAL', 'STARTER', 2, 2, -6], ['Nakuru Express Bodas', 'Peter Kimani', 'ACTIVE', 'FLEET', 41, 44, -300],
  ['Eldoret Swift Riders', 'Ruth Chebet', 'SUSPENDED', 'STARTER', 5, 4, -150], ['Thika Road Movers', 'James Mwangi', 'ACTIVE', 'GROWTH', 18, 21, -45],
  ['Machakos Boda SACCO', 'Faith Mutua', 'TRIAL', 'GROWTH', 9, 11, -3], ['Kitengela Fleet Hub', 'Daniel Saitoti', 'ACTIVE', 'STARTER', 6, 6, -200],
];
const orgs = ORG_SEED.map(([name, owner, status, planCode, mb, rd, ago], i) => {
  const plan = plans.find((p) => p.code === planCode);
  const start = addDays(T, ago % 30 - 30);
  return {
    id: `org_${i + 1}`, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), status,
    owner: { id: `usr_o${i + 1}`, fullName: owner, phone: `+2547000000${String(i + 1).padStart(2, '0')}`, email: null },
    motorbikeCount: mb, riderCount: rd,
    subscription: { id: `sub_${i + 1}`, plan: { id: plan.id, code: plan.code, name: plan.name }, status: status === 'TRIAL' ? 'TRIALING' : status === 'SUSPENDED' ? 'PAST_DUE' : 'ACTIVE', billingCycle: i === 3 ? 'ANNUAL' : 'MONTHLY', amount: i === 3 ? plan.annualPrice : plan.monthlyPrice, currentPeriodStart: at(start), currentPeriodEnd: at(addDays(start, i === 3 ? 365 : 30)), trialEndsAt: status === 'TRIAL' ? at(addDays(T, 14 + ago)) : null },
    createdAt: at(addDays(T, ago)), lastActivityAt: status === 'SUSPENDED' ? at(addDays(T, -20)) : at(addDays(T, -(i % 3)), 20),
    country: 'KE', currency: 'KES', timezone: TZ, phone: `+2547000000${String(i + 1).padStart(2, '0')}`, email: null, address: null,
    suspendedAt: status === 'SUSPENDED' ? at(addDays(T, -18)) : null, suspendedReason: status === 'SUSPENDED' ? 'Subscription unpaid for 30 days' : null,
  };
});
const subPayments = {};
const settings = { platformName: 'BodaManager', defaultCurrency: 'KES', defaultCountry: 'KE', defaultTimezone: TZ, maintenanceMode: false, maintenanceMessage: null, notifications: { ownerNewDeclaration: true, riderDecision: true, expiryReminders: true } };
const audit = [
  ['organization.create', 'Organization', 'org_7', 'Amina Hassan'], ['subscription.payment', 'Subscription', 'sub_4', 'Amina Hassan'],
  ['organization.status', 'Organization', 'org_5', 'Amina Hassan'], ['plan.update', 'SubscriptionPlan', 'plan_growth', 'Amina Hassan'],
  ['user.status', 'User', 'usr_o9', 'Amina Hassan'], ['settings.update', 'PlatformSetting', 'platform', 'Amina Hassan'],
].map(([action, entityType, entityId, actorName], i) => ({ id: uid('al'), createdAt: at(addDays(T, -i * 2), 11 + i), action, entityType, entityId, actorName, actorRole: 'SUPER_ADMIN', organizationName: null, before: action === 'organization.status' ? { status: 'ACTIVE' } : null, after: action === 'organization.status' ? { status: 'SUSPENDED', reason: 'Subscription unpaid for 30 days' } : { ok: true }, ip: '41.90.64.12' }));
const authEvents = [
  ...Array.from({ length: 6 }, (_, i) => ({ id: uid('ae'), type: 'LOGIN_FAILED', identifier: '+254799123456', userId: null, userName: null, ip: '102.68.79.3', userAgent: 'Mozilla/5.0 (Linux; Android 11)', at: new Date(Date.now() - (i + 1) * 40_000).toISOString() })),
  { id: uid('ae'), type: 'REFRESH_REUSE_DETECTED', identifier: null, userId: 'usr_o2', userName: 'Hassan Ali', ip: '197.232.1.44', userAgent: 'Chrome 131', at: at(addDays(T, -1), 22) },
  { id: uid('ae'), type: 'LOGIN_SUCCESS', identifier: '+254700000001', userId: 'usr_o1', userName: 'Grace Kariuki', ip: '41.90.64.12', userAgent: 'Chrome 131', at: at(T, 7, 55) },
];
const adminUsers = [
  ...orgs.map((o) => ({ id: o.owner.id, fullName: o.owner.fullName, email: o.owner.email, phone: o.owner.phone, status: o.status === 'SUSPENDED' ? 'DISABLED' : 'ACTIVE', type: 'owner', platformRole: null, organizations: [{ id: o.id, name: o.name, role: 'OWNER' }], lastLoginAt: o.lastActivityAt, createdAt: o.createdAt })),
  { id: 'usr_rider', fullName: 'Kevin Otieno', email: null, phone: '+254711000001', status: 'ACTIVE', type: 'rider', platformRole: null, organizations: [{ id: 'org_1', name: 'Kariuki Boda Ventures', role: 'RIDER' }], lastLoginAt: at(T, 8), createdAt: at(addDays(T, -200)) },
  { id: 'usr_admin', fullName: 'Amina Hassan', email: 'admin@bodamanager.local', phone: null, status: 'ACTIVE', type: 'platform', platformRole: 'SUPER_ADMIN', organizations: [], lastLoginAt: at(T, 7), createdAt: at(addDays(T, -400)) },
];
const asListItem = ({ country, currency, timezone, phone, email, address, suspendedAt, suspendedReason, ...o }) => o;

// ── http ─────────────────────────────────────────────────
const send = (res, status, body, headers = {}) => {
  res.writeHead(status, { 'content-type': 'application/json', ...headers });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const err = (res, status, code, message, details) => send(res, status, { error: { code, message, details, requestId: uid('req') } });
const readBody = (req) => new Promise((resolve) => {
  let raw = ''; req.on('data', (c) => (raw += c)); req.on('end', () => { try { resolve(raw && req.headers['content-type']?.includes('json') ? JSON.parse(raw) : {}); } catch { resolve({}); } });
});
const cookieUser = (req) => /bm_preview=(\w+)/.exec(req.headers.cookie ?? '')?.[1];
const authed = (req) => tokens.get((req.headers.authorization ?? '').replace('Bearer ', ''));
const issue = (res, key) => {
  const accessToken = randomUUID(); tokens.set(accessToken, key);
  send(res, 200, { accessToken, expiresIn: 900, user: users[key], mustChangePassword: false }, { 'set-cookie': `bm_preview=${key}; Path=/api/v1/auth; HttpOnly; SameSite=Lax` });
};

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  const path = url.pathname.replace(/^\/api\/v1/, '');
  const q = url.searchParams;
  const method = req.method;
  const body = ['POST', 'PATCH', 'PUT'].includes(method) ? await readBody(req) : {};
  const seg = path.split('/').filter(Boolean);

  if (path === '/public/status') return send(res, 200, { platformName: settings.platformName, maintenanceMode: settings.maintenanceMode, maintenanceMessage: settings.maintenanceMessage });
  if (path === '/auth/login' && method === 'POST') {
    if (body.app === 'owner') return err(res, 401, 'INVALID_CREDENTIALS', 'The owner app preview runs on port 3000.');
    return issue(res, body.app === 'admin' ? 'admin' : 'rider');
  }
  if (path === '/auth/refresh') { const k = cookieUser(req); return k && users[k] ? issue(res, k) : err(res, 401, 'UNAUTHENTICATED', 'Please sign in.'); }
  if (path === '/auth/forgot-password') return send(res, 202, { ok: true });
  if (path.startsWith('/auth/logout')) return send(res, 204, undefined, { 'set-cookie': 'bm_preview=; Path=/api/v1/auth; Max-Age=0' });

  const who = authed(req);
  if (!who) return err(res, 401, 'UNAUTHENTICATED', 'Please sign in.');
  if (path === '/auth/me') return send(res, 200, {
    user: users[who], memberships: [], platformRole: users[who].platformRole,
    rider: who === 'rider' ? { id: 'rd_1', organizationId: 'org_1', organizationName: 'Kariuki Boda Ventures', timezone: TZ, status: 'ACTIVE' } : null,
  });
  if (path === '/auth/change-password') return send(res, 204);

  // ── rider (/me) ──
  if (seg[0] === 'me') {
    if (who !== 'rider') return err(res, 403, 'FORBIDDEN', 'Riders only.');
    const L = riderLedger();
    const isRest = new Date(`${T}T12:00:00Z`).getUTCDay() === 0;
    if (path === '/me/dashboard') return send(res, 200, {
      rider: { id: 'rd_1', fullName: 'Kevin Otieno', riderCode: 'R-0001', status: 'ACTIVE', photoUrl: null, canAct: true },
      organization: { name: 'Kariuki Boda Ventures', timezone: TZ, currency: 'KES', ownerName: 'Grace Kariuki' },
      motorbike: bike, schedule: { frequency: 'DAILY', amount: '500.00', restDays: [0], dueTime: '21:00' },
      today: { date: T, due: isRest ? '0.00' : '500.00', approved: money(L.approvedToday), pending: money(L.pending), isRestDay: isRest, status: isRest ? null : 'OPEN' },
      outstanding: money(L.outstanding), credit: money(L.credit), net: money(L.net), nextDeadline: at(T, 21),
      pendingDeclarations: payments.filter((p) => p.status === 'PENDING'),
      recentActivity: payments.slice(0, 5).map((p) => ({ id: p.id, at: p.submittedAt, kind: 'payment', title: `Payment via ${p.method === 'MPESA' ? 'M-Pesa' : p.method}`, status: p.status, amount: p.amount })),
      unreadNotifications: notifications.filter((n) => !n.readAt).length, latestAnnouncement: announcements[0],
    });
    if (path === '/me/payments/suggestions') {
      const owed = Math.max(0, L.outstanding - L.pending);
      const chips = [{ key: 'today', label: "Today's target", amount: '500.00' }, { key: 'balance', label: 'Clear my balance', amount: money(owed) }, { key: 'week', label: 'One week ahead', amount: '3500.00' }]
        .filter((c, i, a) => Number(c.amount) > 0 && a.findIndex((x) => x.amount === c.amount) === i);
      return send(res, 200, { chips, min: '1.00', max: money(Math.max(50000, L.outstanding + 3500)), allowCustom: true, outstanding: money(L.outstanding), pending: money(L.pending) });
    }
    if (path === '/me/payments' && method === 'GET') { const s = q.get('status'); return send(res, 200, page(s ? payments.filter((p) => p.status === s) : payments, q)); }
    if (path === '/me/payments' && method === 'POST') {
      const amt = Number(body.amount);
      if (!(amt > 0)) return err(res, 400, 'VALIDATION_FAILED', 'Check the amount.', { fields: { amount: 'Amount must be greater than zero' } });
      const p = mkPayment(0, amt, 'PENDING', { method: body.method ?? 'MPESA', transactionReference: body.transactionReference?.toUpperCase?.() ?? null, note: body.note ?? null, submittedAt: new Date().toISOString(), reviewedAt: null, reviewedByName: null });
      payments.unshift(p); return send(res, 201, p);
    }
    if (seg[1] === 'payments' && seg[3] === 'dispute') { const p = payments.find((x) => x.id === seg[2]); if (!p) return err(res, 404, 'NOT_FOUND', 'Not found'); p.status = 'DISPUTED'; return send(res, 200, p); }
    if (seg[1] === 'payments' && seg[3] === 'receipt') return err(res, 404, 'NOT_FOUND', 'Receipts are generated by the real API.');
    if (path === '/me/obligations') return send(res, 200, page([], q));
    if (path === '/me/leave-types') return send(res, 200, leaveTypes);
    if (path === '/me/leave' && method === 'GET') return send(res, 200, page(leave, q));
    if (path === '/me/leave' && method === 'POST') {
      const lt = leaveTypes.find((t) => t.id === body.leaveTypeId) ?? leaveTypes[0];
      const days = Math.round((new Date(body.endDate) - new Date(body.startDate)) / 86400000) + 1;
      const l = { id: uid('lv'), rider: riderRef, leaveType: { id: lt.id, name: lt.name, code: lt.code }, startDate: body.startDate, endDate: body.endDate, days, reason: body.reason, status: 'PENDING', decidedByName: null, decidedAt: null, decisionNote: null, createdAt: new Date().toISOString(), attachments: [] };
      leave.unshift(l); return send(res, 201, l);
    }
    if (seg[1] === 'leave' && seg[3] === 'cancel') { const l = leave.find((x) => x.id === seg[2]); if (l) l.status = 'CANCELLED'; return send(res, 200, l); }
    if (path === '/me/sick-offs' && method === 'GET') return send(res, 200, page(sickOffs, q));
    if (path === '/me/sick-offs' && method === 'POST') {
      const s = { id: uid('so'), rider: riderRef, startDate: body.startDate, expectedReturnDate: body.expectedReturnDate, actualReturnDate: null, description: body.description ?? null, status: 'PENDING', clarificationNote: null, decidedByName: null, decidedAt: null, decisionNote: null, createdAt: new Date().toISOString(), attachments: [], attachmentCount: (body.attachmentFileIds ?? []).length };
      sickOffs.unshift(s); return send(res, 201, s);
    }
    if (seg[1] === 'sick-offs' && seg[3] === 'respond') { const s = sickOffs.find((x) => x.id === seg[2]); if (s) s.status = 'PENDING'; return send(res, 200, s); }
    if (path === '/me/notifications') return send(res, 200, { ...page(notifications, q), unread: notifications.filter((n) => !n.readAt).length });
    if (path === '/me/notifications/read-all') { notifications.forEach((n) => (n.readAt ??= new Date().toISOString())); return send(res, 204); }
    if (seg[1] === 'notifications' && seg[3] === 'read') { const n = notifications.find((x) => x.id === seg[2]); if (n) n.readAt ??= new Date().toISOString(); return send(res, 204); }
    if (path === '/me/announcements') return send(res, 200, page(announcements, q));
    if (path === '/me/profile' && method === 'GET') return send(res, 200, profile);
    if (path === '/me/profile' && method === 'PATCH') { Object.assign(profile, body); return send(res, 200, profile); }
    if (path === '/me/files' && method === 'POST') return send(res, 201, { id: uid('file'), originalName: 'attachment', mimeType: 'application/pdf', sizeBytes: 1024 });
    return err(res, 404, 'NOT_FOUND', `Preview API has no ${method} ${path}`);
  }

  // ── platform admin (/admin) ──
  if (seg[0] === 'admin') {
    if (who !== 'admin') return err(res, 403, 'FORBIDDEN', 'Platform staff only.');
    if (path === '/admin/dashboard') {
      const count = (s) => orgs.filter((o) => o.status === s).length;
      const mrr = orgs.filter((o) => o.status !== 'TRIAL' && o.status !== 'SUSPENDED').reduce((s, o) => s + Number(o.subscription.amount) / (o.subscription.billingCycle === 'ANNUAL' ? 12 : 1), 0);
      return send(res, 200, {
        organizations: { total: orgs.length, trial: count('TRIAL'), active: count('ACTIVE'), suspended: count('SUSPENDED'), deactivated: count('DEACTIVATED') },
        owners: orgs.length, riders: orgs.reduce((s, o) => s + o.riderCount, 0), motorbikes: orgs.reduce((s, o) => s + o.motorbikeCount, 0),
        newRegistrations: Array.from({ length: 30 }, (_, i) => ({ date: addDays(T, i - 29), count: [0, 1, 0, 0, 2, 0, 1][i % 7] })),
        revenue: { thisMonth: money(mrr * 0.8), lastMonth: money(mrr * 0.92), mrr: money(mrr), arr: money(mrr * 12) },
        subscriptions: { trialing: count('TRIAL'), active: count('ACTIVE'), pastDue: count('SUSPENDED'), expired: 1, renewalsDue14d: 3 },
        recentOrganizations: [...orgs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 5).map(asListItem),
        recentAuthAlerts: authEvents.filter((e) => e.type !== 'LOGIN_SUCCESS').slice(0, 5).map(({ id, type, identifier, ip, at: a }) => ({ id, type, identifier, ip, at: a })),
      });
    }
    if (path === '/admin/organizations' && method === 'GET') {
      let rows = orgs; const s = q.get('status'); const term = q.get('q')?.toLowerCase();
      if (s) rows = rows.filter((o) => o.status === s); if (term) rows = rows.filter((o) => o.name.toLowerCase().includes(term));
      return send(res, 200, page(rows.map(asListItem), q));
    }
    if (path === '/admin/organizations' && method === 'POST') {
      const plan = plans.find((p) => p.id === body.planId) ?? plans[0];
      const o = { ...orgs[2], id: uid('org'), name: body.name, slug: String(body.name).toLowerCase().replace(/[^a-z0-9]+/g, '-'), status: 'TRIAL', motorbikeCount: 0, riderCount: 0, createdAt: new Date().toISOString(), owner: { id: uid('usr'), fullName: body.ownerFullName, phone: body.ownerPhone, email: body.ownerEmail ?? null }, subscription: { ...orgs[2].subscription, plan: { id: plan.id, code: plan.code, name: plan.name } } };
      orgs.unshift(o); return send(res, 201, { organization: asListItem(o), ownerCredentials: { identifier: body.ownerPhone, temporaryPassword: 'Tx7-pq2-Lm' } });
    }
    if (seg[1] === 'organizations' && seg[2]) {
      const o = orgs.find((x) => x.id === seg[2]); if (!o) return err(res, 404, 'NOT_FOUND', 'Organisation not found');
      if (seg[3] === 'status') { o.status = body.status; o.suspendedReason = body.status === 'SUSPENDED' ? body.reason : null; o.suspendedAt = body.status === 'SUSPENDED' ? new Date().toISOString() : null; }
      else if (seg[3] === 'subscriptions') { const plan = plans.find((p) => p.id === body.planId) ?? plans[0]; o.subscription = { ...o.subscription, id: uid('sub'), plan: { id: plan.id, code: plan.code, name: plan.name }, billingCycle: body.billingCycle, status: 'ACTIVE', amount: body.billingCycle === 'ANNUAL' ? plan.annualPrice : plan.monthlyPrice }; }
      else if (method === 'PATCH') Object.assign(o, body);
      return send(res, 200, {
        ...o, owners: [{ ...o.owner, role: 'OWNER', lastLoginAt: o.lastActivityAt }],
        subscriptionHistory: [{ ...o.subscription, createdAt: o.subscription.currentPeriodStart, payments: subPayments[o.subscription.id] ?? [] }],
        activity: { paymentsLast30d: o.riderCount * 22, activeRiders: o.riderCount, lastLoginAt: o.lastActivityAt },
      });
    }
    if (path === '/admin/users') { const t = q.get('type'); return send(res, 200, page(t ? adminUsers.filter((u) => u.type === t) : adminUsers, q)); }
    if (seg[1] === 'users' && seg[2]) {
      const u = adminUsers.find((x) => x.id === seg[2]); if (!u) return err(res, 404, 'NOT_FOUND', 'User not found');
      if (seg[3] === 'status') u.status = body.status;
      return send(res, 200, { ...u, authEvents: authEvents.filter((e) => e.userId === u.id).map(({ id, type, ip, userAgent, at: a }) => ({ id, type, ip, userAgent, at: a })), activeSessions: u.status === 'ACTIVE' ? 1 : 0 });
    }
    if (path === '/admin/plans' && method === 'GET') return send(res, 200, page(plans, q));
    if (path === '/admin/plans' && method === 'POST') { const p = { ...body, id: uid('plan'), currency: 'KES', activeSubscriptions: 0 }; plans.push(p); return send(res, 201, p); }
    if (seg[1] === 'plans' && seg[2]) { const p = plans.find((x) => x.id === seg[2]); Object.assign(p ?? {}, body); return send(res, 200, p); }
    if (path === '/admin/subscriptions') {
      let rows = orgs.map((o) => ({ ...o.subscription, organization: { id: o.id, name: o.name, status: o.status }, createdAt: o.subscription.currentPeriodStart }));
      const s = q.get('status'); if (s) rows = rows.filter((r) => r.status === s);
      const within = Number(q.get('expiringWithinDays')); if (within) rows = rows.filter((r) => new Date(r.currentPeriodEnd) - Date.now() < within * 86400000);
      return send(res, 200, page(rows, q));
    }
    if (seg[1] === 'subscriptions' && seg[3] === 'payments') {
      const p = { id: uid('sp'), amount: money(body.amount), method: body.method, reference: body.reference ?? null, paidAt: body.paidAt, periodStart: new Date().toISOString(), periodEnd: new Date(Date.now() + 30 * 86400000).toISOString() };
      (subPayments[seg[2]] ??= []).push(p); return send(res, 201, p);
    }
    if (seg[1] === 'subscriptions' && seg[3] === 'cancel') { const o = orgs.find((x) => x.subscription.id === seg[2]); if (o) o.subscription.status = 'CANCELLED'; return send(res, 200, o?.subscription); }
    if (path === '/admin/settings') { if (method === 'PUT') Object.assign(settings, body); return send(res, 200, settings); }
    if (path === '/admin/audit-logs') return send(res, 200, page(audit, q));
    if (path === '/admin/auth-events') { const t = q.get('type'); return send(res, 200, page(t ? authEvents.filter((e) => e.type === t) : authEvents, q)); }
    return err(res, 404, 'NOT_FOUND', `Preview API has no ${method} ${path}`);
  }
  return err(res, 404, 'NOT_FOUND', `Preview API has no ${method} ${path}`);
});

server.listen(PORT, () => console.log(`Preview API (rider + admin) on http://localhost:${PORT}/api/v1`));

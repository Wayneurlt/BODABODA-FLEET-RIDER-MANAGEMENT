// Dev-only demo API for previewing the owner app without Postgres or the NestJS API.
// It mirrors the /api/v1 contract (docs/API_SPECIFICATION.md, packages/shared api-types)
// with in-memory Kenyan fleet data. It is NOT the product API and never ships.
// Any password works. Owner login: 0700 000 001 (or anything).
import http from 'node:http';
import { randomUUID } from 'node:crypto';

const PORT = Number(process.env.DEMO_API_PORT ?? 4100);
const TZ = 'Africa/Nairobi';

// ── helpers ──────────────────────────────────────────────
const m = (cents) => (cents / 100).toFixed(2);
const c = (money) => Math.round(Number(money ?? 0) * 100);
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const addDays = (d, n) => {
  const x = new Date(`${d}T00:00:00Z`);
  x.setUTCDate(x.getUTCDate() + n);
  return x.toISOString().slice(0, 10);
};
const dow = (d) => new Date(`${d}T12:00:00Z`).getUTCDay();
const at = (d, hh = 9, mm = 0) => new Date(`${d}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+03:00`).toISOString();
let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const mpesaRef = () => Array.from({ length: 10 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'[Math.floor(rand() * 34)]).join('');
const id = (p) => `${p}_${randomUUID().slice(0, 8)}`;

let receiptSeq = 1000;
const TODAY = todayIso();
const MONTH_START = `${TODAY.slice(0, 8)}01`;

// ── seed data ───────────────────────────────────────────
const owner = { id: 'usr_owner', fullName: 'Wanjiru Kamau', email: 'wanjiru@kamaufleet.co.ke', phone: '+254700000001', platformRole: null, mustChangePassword: false };
const settings = { waiveOnApprovedLeave: true, waiveOnApprovedSickOff: true, allowCustomAmounts: true, defaultDueTime: '21:00', defaultRestDays: [0], receiptPrefix: 'KBF', expiryReminderDays: 30 };
const org = {
  id: 'org_kamau', name: 'Kamau Boda Fleet', slug: 'kamau-boda-fleet', status: 'ACTIVE', country: 'KE', currency: 'KES', timezone: TZ,
  phone: '+254700000001', email: 'hello@kamaufleet.co.ke', address: 'Kahawa West, Nairobi', trialEndsAt: null, settings,
  subscription: { id: 'sub_1', plan: { id: 'plan_growth', code: 'GROWTH', name: 'Growth' }, status: 'ACTIVE', billingCycle: 'MONTHLY', amount: '2500.00', currentPeriodStart: at(addDays(TODAY, -12)), currentPeriodEnd: at(addDays(TODAY, 18)), trialEndsAt: null },
};

const BIKES = [
  ['KMFA 214B', 'Bajaj', 'Boxer BM150', 2023, 'GOOD'], ['KMFB 882C', 'TVS', 'HLX 125', 2022, 'GOOD'], ['KMEZ 371K', 'Honda', 'Ace CB125', 2021, 'FAIR'],
  ['KMFC 105D', 'Bajaj', 'Boxer BM150', 2024, 'EXCELLENT'], ['KMFD 640A', 'Haojue', 'HJ125-8', 2023, 'GOOD'], ['KMEY 918H', 'TVS', 'Star HLX 150', 2021, 'FAIR'],
  ['KMFE 233L', 'Bajaj', 'Boxer X150', 2024, 'NEW'], ['KMEX 557P', 'Honda', 'Ace CB125', 2020, 'POOR'], ['KMFF 790Q', 'Bajaj', 'Boxer BM150', 2024, 'NEW'],
];
const motorbikes = BIKES.map(([reg, make, model, year, condition], i) => ({
  id: `mb_${i + 1}`, registrationNumber: reg, make, model, year, condition,
  status: i === 7 ? 'UNDER_MAINTENANCE' : i === 8 ? 'UNASSIGNED' : 'ACTIVE',
  colour: pick(['Red', 'Black', 'Blue']), chassisNumber: `MD2A${100000 + i * 731}`, engineNumber: `DUZ${200000 + i * 913}`,
  purchaseDate: addDays(TODAY, -300 - i * 40), purchasePrice: m((118000 + i * 3500) * 100),
  insuranceProvider: pick(['Jubilee', 'Britam', 'APA']), insurancePolicyNumber: `POL-${4400 + i}`,
  insuranceExpiry: i === 2 ? addDays(TODAY, 9) : i === 5 ? addDays(TODAY, -3) : addDays(TODAY, 60 + i * 20),
  inspectionExpiry: i === 4 ? addDays(TODAY, 21) : addDays(TODAY, 120 + i * 10),
  odometerKm: 8000 + i * 4100, branch: null, notes: null, createdAt: at(addDays(TODAY, -300 - i * 40)),
}));

const RIDERS = [
  ['Brian Otieno', 'ACTIVE', 600], ['Kevin Mwangi', 'ACTIVE', 600], ['Dennis Kiprotich', 'ACTIVE', 550], ['Peter Njoroge', 'ACTIVE', 600],
  ['Samuel Wekesa', 'ON_LEAVE', 500], ['Collins Ochieng', 'ACTIVE', 650], ['Joseph Mutua', 'SICK_OFF', 500], ['Felix Kiptoo', 'SUSPENDED', 600],
  ['Erick Kamau', 'ACTIVE', 600],
];
const riders = RIDERS.map(([fullName, status, rate], i) => ({
  id: `rd_${i + 1}`, riderCode: `R-${String(i + 1).padStart(3, '0')}`, fullName, status, rate: rate * 100,
  phone: `+2547110000${String(i + 1).padStart(2, '0')}`, email: null, photoUrl: null,
  nationalId: `${31000000 + i * 7919}`, dateOfBirth: `199${i % 10}-0${(i % 9) + 1}-1${i % 9}`,
  emergencyContactName: pick(['Mary', 'Grace', 'Faith', 'Lucy']) + ' ' + fullName.split(' ')[1], emergencyContactPhone: `+2547220000${String(i + 1).padStart(2, '0')}`,
  emergencyContactRelation: pick(['Wife', 'Mother', 'Sister']), residentialArea: pick(['Githurai 45', 'Kahawa Sukari', 'Zimmerman', 'Roysambu']),
  employedOn: addDays(TODAY, -200 - i * 25), licenceNumber: `DL${700000 + i * 37}`, licenceClass: 'A2',
  licenceExpiry: i === 3 ? addDays(TODAY, 14) : addDays(TODAY, 400), notes: null, terminatedOn: null, terminationReason: null,
  createdAt: at(addDays(TODAY, -200 - i * 25)), hasLogin: true,
}));
// rider i rides bike i, except Erick (index 8) is unassigned; bike 7 in garage has no rider.
const assignments = riders.slice(0, 8).filter((_, i) => i !== 7).map((r) => {
  const i = Number(r.id.split('_')[1]) - 1;
  return { id: `as_${i + 1}`, riderId: r.id, motorbikeId: motorbikes[i].id, type: 'PERMANENT', startsAt: at(addDays(TODAY, -180)), endsAt: null, plannedEndAt: null, endedReason: null, notes: null, createdByName: owner.fullName };
});
assignments.push({ id: 'as_8', riderId: 'rd_8', motorbikeId: 'mb_8', type: 'PERMANENT', startsAt: at(addDays(TODAY, -180)), endsAt: at(addDays(TODAY, -6)), plannedEndAt: null, endedReason: 'Rider suspended', notes: null, createdByName: owner.fullName });
const schedules = riders.map((r) => ({ id: `sc_${r.id}`, riderId: r.id, frequency: 'DAILY', amount: m(r.rate), restDays: [0], weeklyDueDay: null, customIntervalDays: null, dueTime: '21:00', effectiveFrom: addDays(TODAY, -180), effectiveTo: null, notes: null, active: true, createdAt: at(addDays(TODAY, -180)) }));

const activeAssignment = (riderId) => assignments.find((a) => a.riderId === riderId && !a.endsAt);
const bikeRef = (b) => (b ? { id: b.id, registrationNumber: b.registrationNumber, make: b.make, model: b.model } : null);
const riderRef = (r) => (r ? { id: r.id, fullName: r.fullName, riderCode: r.riderCode, photoUrl: null } : null);
const bikeOf = (riderId) => bikeRef(motorbikes.find((b) => b.id === activeAssignment(riderId)?.motorbikeId));
const R = (rid) => riders.find((r) => r.id === rid);

// Obligations (last 35 days, Sundays off) and payments.
const obligations = [];
const payments = [];
const leave = [];
const sickOffs = [];
const LEAVE_DAYS = { rd_5: [addDays(TODAY, -2), addDays(TODAY, 3)] };
const SICK_DAYS = { rd_7: [addDays(TODAY, -1), addDays(TODAY, 4)] };
const inRange = (d, [a, b]) => d >= a && d <= b;

for (const r of riders) {
  for (let k = 34; k >= 0; k--) {
    const d = addDays(TODAY, -k);
    if (dow(d) === 0) continue;
    if (r.id === 'rd_9' && k < 10) continue; // unassigned lately
    if (r.id === 'rd_8' && k < 6) continue; // suspended
    const waived = (LEAVE_DAYS[r.id] && inRange(d, LEAVE_DAYS[r.id])) || (SICK_DAYS[r.id] && inRange(d, SICK_DAYS[r.id]));
    const o = { id: `ob_${r.id}_${d}`, riderId: r.id, periodStart: d, periodEnd: d, dueAt: at(d, 21), amountDue: r.rate, amountAdjusted: waived ? -r.rate : 0, settled: 0, waivedReason: waived ? (LEAVE_DAYS[r.id] ? 'Approved leave' : 'Approved sick-off') : null };
    obligations.push(o);
    if (waived) continue;
    const roll = rand();
    if (k === 0) {
      // Today: some pending declarations, some approved, some nothing yet.
      if (['rd_1', 'rd_2', 'rd_4', 'rd_6'].includes(r.id)) payments.push(mkPayment(r, d, r.rate, 'PENDING', k));
      else if (r.id === 'rd_3') payments.push(mkPayment(r, d, r.rate, 'APPROVED', k));
      continue;
    }
    if (k === 1 && r.id === 'rd_9') { payments.push(mkPayment(r, d, 40000, 'PENDING', k)); continue; }
    if (roll < 0.08) continue; // missed
    const amount = roll < 0.18 ? Math.round(r.rate * 0.6 / 1000) * 1000 : r.rate;
    payments.push(mkPayment(r, d, amount, 'APPROVED', k));
  }
}
function mkPayment(r, d, amount, status, k) {
  const method = rand() < 0.82 ? 'MPESA' : 'CASH';
  const submittedAt = at(d, 18 + Math.floor(rand() * 4), Math.floor(rand() * 59));
  const p = {
    id: id('pm'), riderId: r.id, motorbike: bikeOf(r.id), amount, method, transactionReference: method === 'MPESA' ? mpesaRef() : null,
    note: null, paidOn: d, status, source: 'RIDER_DECLARATION', submittedAt,
    reviewedAt: status === 'PENDING' ? null : at(addDays(d, 1), 7, 30), reviewedByName: status === 'PENDING' ? null : owner.fullName,
    rejectionReason: null, receiptNumber: null, history: [],
  };
  if (status === 'APPROVED') settle(p);
  return p;
}
function settle(p) {
  p.receiptNumber = `${settings.receiptPrefix}-${++receiptSeq}`;
  let left = p.amount;
  const open = obligations.filter((o) => o.riderId === p.riderId && o.amountDue + o.amountAdjusted - o.settled > 0 && o.periodStart <= p.paidOn).sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1));
  // pay the same day first, then oldest
  open.sort((a, b) => (a.periodStart === p.paidOn ? -1 : b.periodStart === p.paidOn ? 1 : a.periodStart < b.periodStart ? -1 : 1));
  p.allocations = [];
  for (const o of open) {
    if (left <= 0) break;
    const take = Math.min(left, o.amountDue + o.amountAdjusted - o.settled);
    o.settled += take;
    left -= take;
    p.allocations.push({ id: id('al'), obligationId: o.id, periodStart: o.periodStart, periodEnd: o.periodEnd, amount: m(take), createdAt: p.reviewedAt ?? new Date().toISOString(), reversedAt: null });
  }
  p.unallocated = left;
}
// A rejected one, a disputed one, and a duplicate reference among today's pending.
{
  const rej = mkPayment(R('rd_2'), addDays(TODAY, -3), 60000, 'REJECTED', 3);
  rej.rejectionReason = 'No M-Pesa message received for this code.';
  payments.push(rej);
  const dis = mkPayment(R('rd_6'), addDays(TODAY, -5), 65000, 'DISPUTED', 5);
  dis.rejectionReason = 'Amount does not match statement.';
  dis.disputes = [{ id: id('dp'), reason: 'I sent 650 at 8pm, here is the code again.', status: 'OPEN', resolution: null, createdAt: at(addDays(TODAY, -4), 8), resolvedAt: null }];
  payments.push(dis);
  const pend = payments.filter((p) => p.status === 'PENDING' && p.method === 'MPESA');
  if (pend.length >= 2) pend[1].transactionReference = pend[0].transactionReference;
}

leave.push(
  { id: 'lv_1', riderId: 'rd_5', leaveType: { id: 'lt_annual', name: 'Annual leave', code: 'ANNUAL' }, startDate: LEAVE_DAYS.rd_5[0], endDate: LEAVE_DAYS.rd_5[1], days: 5, reason: 'Going home to Bungoma for a family function.', status: 'APPROVED', decidedByName: owner.fullName, decidedAt: at(addDays(TODAY, -6)), decisionNote: null, createdAt: at(addDays(TODAY, -8)), attachments: [] },
  { id: 'lv_2', riderId: 'rd_1', leaveType: { id: 'lt_annual', name: 'Annual leave', code: 'ANNUAL' }, startDate: addDays(TODAY, 6), endDate: addDays(TODAY, 8), days: 3, reason: "Brother's wedding in Kisumu.", status: 'PENDING', decidedByName: null, decidedAt: null, decisionNote: null, createdAt: at(addDays(TODAY, -1), 19), attachments: [] },
  { id: 'lv_3', riderId: 'rd_4', leaveType: { id: 'lt_comp', name: 'Compassionate leave', code: 'COMPASSIONATE' }, startDate: addDays(TODAY, 2), endDate: addDays(TODAY, 3), days: 2, reason: 'Funeral of an uncle in Murang’a.', status: 'PENDING', decidedByName: null, decidedAt: null, decisionNote: null, createdAt: at(TODAY, 7, 40), attachments: [] },
);
sickOffs.push(
  { id: 'so_1', riderId: 'rd_7', startDate: SICK_DAYS.rd_7[0], expectedReturnDate: SICK_DAYS.rd_7[1], actualReturnDate: null, description: 'Malaria, clinic gave 5 days rest.', status: 'PENDING', clarificationNote: null, decidedByName: null, decidedAt: null, decisionNote: null, createdAt: at(addDays(TODAY, -1), 8), attachments: [], attachmentCount: 1 },
);
const leaveTypes = [
  { id: 'lt_annual', code: 'ANNUAL', name: 'Annual leave', description: null, waivesRemittance: true, maxDaysPerYear: 14, requiresDocument: false, isActive: true },
  { id: 'lt_comp', code: 'COMPASSIONATE', name: 'Compassionate leave', description: 'Bereavement and family emergencies', waivesRemittance: true, maxDaysPerYear: 7, requiresDocument: false, isActive: true },
  { id: 'lt_unpaid', code: 'UNPAID', name: 'Unpaid leave', description: null, waivesRemittance: false, maxDaysPerYear: null, requiresDocument: false, isActive: true },
];

const expenses = [
  ['mb_8', 'MAINTENANCE', 'Clutch plates and cable', 3800, -2], ['mb_3', 'SPARE_PARTS', 'Rear tyre', 2600, -5], ['mb_1', 'MAINTENANCE', 'Routine service + oil', 1500, -9],
  [null, 'LICENSING', 'County parking stickers (9 bikes)', 4500, -12], ['mb_6', 'INSURANCE', 'Third-party renewal', 6200, -20], ['mb_2', 'FUEL', 'Fuel advance', 500, -1],
  ['mb_5', 'SPARE_PARTS', 'Brake pads', 900, -15], [null, 'OTHER', 'Reflector jackets (5)', 2500, -25],
].map(([mb, category, description, amt, k], i) => ({ id: `ex_${i + 1}`, motorbikeId: mb, category, description, amount: amt * 100, expenseDate: addDays(TODAY, k), receiptFileId: null, recordedByName: owner.fullName, voidedAt: null, voidReason: null, createdAt: at(addDays(TODAY, k), 14) }));

const maintenanceSchedules = [
  { id: 'ms_1', motorbikeId: 'mb_1', title: 'Oil change & service', intervalKm: 2000, intervalDays: 30, lastServiceOn: addDays(TODAY, -9), lastServiceKm: 7800, nextDueOn: addDays(TODAY, 21), nextDueKm: 9800, isActive: true },
  { id: 'ms_2', motorbikeId: 'mb_3', title: 'Oil change & service', intervalKm: 2000, intervalDays: 30, lastServiceOn: addDays(TODAY, -34), lastServiceKm: 14100, nextDueOn: addDays(TODAY, -4), nextDueKm: 16100, isActive: true },
  { id: 'ms_3', motorbikeId: 'mb_6', title: 'Chain & sprocket check', intervalKm: null, intervalDays: 45, lastServiceOn: addDays(TODAY, -41), lastServiceKm: null, nextDueOn: addDays(TODAY, 4), nextDueKm: null, isActive: true },
];
const maintenanceRecords = [
  { id: 'mr_1', motorbikeId: 'mb_8', scheduleId: null, type: 'REPAIR', status: 'IN_PROGRESS', title: 'Clutch overhaul', description: 'Slipping clutch reported by rider.', serviceDate: addDays(TODAY, -2), odometerKm: 36700, mechanicName: 'Juma Garage', mechanicPhone: '+254733000111', garage: 'Juma Motors, Githurai', labourCost: 1200, partsCost: 3800, parts: [{ id: 'pt_1', name: 'Clutch plates', quantity: 1, unitCost: '2800.00' }, { id: 'pt_2', name: 'Clutch cable', quantity: 1, unitCost: '1000.00' }], downtimeStart: at(addDays(TODAY, -2), 10), downtimeEnd: null, expenseId: 'ex_1', recordedByName: owner.fullName, createdAt: at(addDays(TODAY, -2), 10) },
  { id: 'mr_2', motorbikeId: 'mb_1', scheduleId: 'ms_1', type: 'SERVICE', status: 'COMPLETED', title: 'Oil change & service', description: null, serviceDate: addDays(TODAY, -9), odometerKm: 7800, mechanicName: 'Juma Garage', mechanicPhone: null, garage: 'Juma Motors, Githurai', labourCost: 500, partsCost: 1000, parts: [], downtimeStart: null, downtimeEnd: null, expenseId: 'ex_3', recordedByName: owner.fullName, createdAt: at(addDays(TODAY, -9), 11) },
];
const incidents = [
  { id: 'in_1', riderId: 'rd_8', motorbikeId: 'mb_8', type: 'DISCIPLINARY', severity: 'HIGH', status: 'UNDER_REVIEW', occurredAt: at(addDays(TODAY, -7), 20), location: 'Thika Road, Roysambu', description: 'Bike found parked at a bar after hours with a passenger.', actionTaken: 'Rider suspended pending review.', costAmount: null, reportedByName: owner.fullName, resolvedAt: null, createdAt: at(addDays(TODAY, -7), 21) },
  { id: 'in_2', riderId: 'rd_2', motorbikeId: 'mb_2', type: 'TRAFFIC_OFFENCE', severity: 'LOW', status: 'RESOLVED', occurredAt: at(addDays(TODAY, -16), 9), location: 'Kahawa West', description: 'Fined for carrying two passengers.', actionTaken: 'Warning issued, fine paid by rider.', costAmount: '1000.00', reportedByName: owner.fullName, resolvedAt: at(addDays(TODAY, -15)), createdAt: at(addDays(TODAY, -16), 12) },
];
const announcements = [
  { id: 'an_1', title: 'Helmets for passengers', body: 'From Monday every passenger must wear the second helmet. Traffic police are checking on Thika Road.', publishedAt: at(addDays(TODAY, -3), 8), createdByName: owner.fullName },
];
const notifications = [
  { id: 'nt_1', type: 'payment.declared', title: 'Brian Otieno sent KES 600', body: 'M-Pesa declaration waiting for confirmation.', entityType: 'Payment', entityId: null, readAt: null, createdAt: at(TODAY, 19, 5) },
  { id: 'nt_2', type: 'leave.requested', title: 'Peter Njoroge asked for leave', body: 'Compassionate leave, 2 days.', entityType: 'LeaveRequest', entityId: 'lv_3', readAt: null, createdAt: at(TODAY, 7, 40) },
  { id: 'nt_3', type: 'sickoff.reported', title: 'Joseph Mutua reported sick', body: 'Expected back in 4 days.', entityType: 'SickOffRequest', entityId: 'so_1', readAt: null, createdAt: at(addDays(TODAY, -1), 8) },
  { id: 'nt_4', type: 'document.expiring', title: 'KMEY 918H insurance expired', body: 'Renew to keep the bike on the road.', entityType: 'Motorbike', entityId: 'mb_6', readAt: at(addDays(TODAY, -1)), createdAt: at(addDays(TODAY, -2), 6) },
];
const attendance = new Map(); // `${date}|${riderId}` -> { status, source, note, updatedAt }
for (let k = 1; k <= 60; k++) {
  const d = addDays(TODAY, -k);
  if (dow(d) === 0) continue;
  for (const r of riders) {
    if (d < r.employedOn) continue;
    if (rand() < 0.04) continue; // the odd day nobody marked
    let status = rand() < 0.08 ? 'ABSENT' : 'PRESENT';
    if (LEAVE_DAYS[r.id] && inRange(d, LEAVE_DAYS[r.id])) status = 'APPROVED_LEAVE';
    if (SICK_DAYS[r.id] && inRange(d, SICK_DAYS[r.id])) status = 'SICK_OFF';
    if (r.id === 'rd_8' && k < 6) status = 'SUSPENDED';
    attendance.set(`${d}|${r.id}`, { status, source: 'MANUAL', note: null, updatedAt: at(d, 9) });
  }
}
const activity = [];
const log = (action, summary, entityType, entityId) => activity.unshift({ id: id('ac'), at: new Date().toISOString(), action, summary, actorName: owner.fullName, entityType, entityId });
log('payment.approve', 'Approved KES 550 from Dennis Kiprotich', 'Payment', null);

// ── projections ─────────────────────────────────────────
const outstandingOf = (o) => Math.max(0, o.amountDue + o.amountAdjusted - o.settled);
const obStatus = (o) => (o.amountDue + o.amountAdjusted <= 0 ? 'WAIVED' : o.settled === 0 ? 'OPEN' : o.settled >= o.amountDue + o.amountAdjusted ? 'SETTLED' : 'PARTIALLY_SETTLED');
const riderBalance = (rid) => {
  const owed = obligations.filter((o) => o.riderId === rid && o.periodStart <= TODAY).reduce((s, o) => s + outstandingOf(o), 0);
  const credit = payments.filter((p) => p.riderId === rid && p.status === 'APPROVED').reduce((s, p) => s + (p.unallocated ?? 0), 0);
  return { owed, credit, net: owed - credit };
};
const paymentItem = (p) => ({
  id: p.id, rider: riderRef(R(p.riderId)), motorbike: p.motorbike, amount: m(p.amount), method: p.method, transactionReference: p.transactionReference, note: p.note,
  paidOn: p.paidOn, status: p.status, source: p.source, submittedAt: p.submittedAt, reviewedAt: p.reviewedAt, reviewedByName: p.reviewedByName,
  rejectionReason: p.rejectionReason, receiptNumber: p.receiptNumber, unallocatedAmount: m(p.unallocated ?? 0),
  duplicateReference: !!p.transactionReference && payments.some((q) => q !== p && q.transactionReference === p.transactionReference && ['PENDING', 'APPROVED'].includes(q.status)),
});
const paymentDetail = (p) => ({
  ...paymentItem(p), submittedByName: p.source === 'OWNER_RECORDED' ? owner.fullName : R(p.riderId).fullName, reversedAt: p.reversedAt ?? null, reversedByName: p.reversedAt ? owner.fullName : null,
  reversalReason: p.reversalReason ?? null, allocations: p.allocations ?? [], adjustments: [], disputes: p.disputes ?? [],
  history: [
    { id: `${p.id}_h1`, at: p.submittedAt, action: 'payment.declare', summary: p.source === 'OWNER_RECORDED' ? 'Recorded by owner' : 'Declared by rider', actorName: p.source === 'OWNER_RECORDED' ? owner.fullName : R(p.riderId).fullName, entityType: 'Payment', entityId: p.id },
    ...(p.reviewedAt ? [{ id: `${p.id}_h2`, at: p.reviewedAt, action: `payment.${p.status === 'APPROVED' ? 'approve' : 'reject'}`, summary: p.status === 'APPROVED' ? 'Approved' : `Rejected: ${p.rejectionReason ?? ''}`, actorName: p.reviewedByName, entityType: 'Payment', entityId: p.id }] : []),
  ],
  riderBalance: m(riderBalance(p.riderId).net),
});
const riderItem = (r) => {
  const sc = schedules.find((s) => s.riderId === r.id && s.active);
  return {
    id: r.id, riderCode: r.riderCode, fullName: r.fullName, phone: r.phone, status: r.status, photoUrl: null, motorbike: bikeOf(r.id),
    schedule: sc ? { frequency: sc.frequency, amount: sc.amount } : null, balance: m(riderBalance(r.id).net),
    pendingCount: payments.filter((p) => p.riderId === r.id && p.status === 'PENDING').length, employedOn: r.employedOn, hasLogin: r.hasLogin,
  };
};
const assignmentDto = (a) => ({ id: a.id, rider: riderRef(R(a.riderId)), motorbike: bikeRef(motorbikes.find((b) => b.id === a.motorbikeId)), type: a.type, startsAt: a.startsAt, endsAt: a.endsAt, plannedEndAt: a.plannedEndAt, endedReason: a.endedReason, notes: a.notes, createdByName: a.createdByName, active: !a.endsAt });
const scheduleDto = (s) => { const { riderId, ...rest } = s; return rest; };
const riderDetail = (r) => {
  const bal = riderBalance(r.id);
  const monthObs = obligations.filter((o) => o.riderId === r.id && o.periodStart >= MONTH_START && o.periodStart <= TODAY);
  const att = [...attendance.entries()].filter(([k]) => k.endsWith(`|${r.id}`)).map(([, v]) => v.status);
  const worked = att.filter((s) => ['PRESENT', 'ABSENT'].includes(s));
  return {
    ...riderItem(r), email: r.email, nationalId: r.nationalId, dateOfBirth: r.dateOfBirth, emergencyContactName: r.emergencyContactName, emergencyContactPhone: r.emergencyContactPhone,
    emergencyContactRelation: r.emergencyContactRelation, residentialArea: r.residentialArea, licenceNumber: r.licenceNumber, licenceClass: r.licenceClass, licenceExpiry: r.licenceExpiry,
    notes: r.notes, terminatedOn: r.terminatedOn, terminationReason: r.terminationReason, createdAt: r.createdAt,
    currentAssignment: activeAssignment(r.id) ? assignmentDto(activeAssignment(r.id)) : null,
    activeSchedule: schedules.find((s) => s.riderId === r.id && s.active) ? scheduleDto(schedules.find((s) => s.riderId === r.id && s.active)) : null,
    stats: {
      outstanding: m(bal.owed), credit: m(bal.credit),
      collectedThisMonth: m(payments.filter((p) => p.riderId === r.id && p.status === 'APPROVED' && p.paidOn >= MONTH_START).reduce((s, p) => s + p.amount, 0)),
      expectedThisMonth: m(monthObs.reduce((s, o) => s + o.amountDue + o.amountAdjusted, 0)),
      attendanceRate30d: worked.length ? worked.filter((s) => s === 'PRESENT').length / worked.length : null,
      leaveDaysThisYear: leave.filter((l) => l.riderId === r.id && l.status === 'APPROVED').reduce((s, l) => s + l.days, 0),
      openIncidents: incidents.filter((i) => i.riderId === r.id && i.status !== 'RESOLVED').length,
    },
  };
};
const bikeCollected = (bid, from = MONTH_START, to = TODAY) => payments.filter((p) => p.motorbike?.id === bid && p.status === 'APPROVED' && p.paidOn >= from && p.paidOn <= to).reduce((s, p) => s + p.amount, 0);
const bikeExpenses = (bid, from = '0000', to = TODAY) => expenses.filter((e) => e.motorbikeId === bid && !e.voidedAt && e.expenseDate >= from && e.expenseDate <= to).reduce((s, e) => s + e.amount, 0);
const bikeItem = (b) => ({
  id: b.id, registrationNumber: b.registrationNumber, make: b.make, model: b.model, year: b.year, status: b.status, condition: b.condition,
  riders: assignments.filter((a) => a.motorbikeId === b.id && !a.endsAt).map((a) => riderRef(R(a.riderId))),
  insuranceExpiry: b.insuranceExpiry, inspectionExpiry: b.inspectionExpiry, collectedThisMonth: m(bikeCollected(b.id)),
});
const bikeDetail = (b) => ({
  ...bikeItem(b), colour: b.colour, chassisNumber: b.chassisNumber, engineNumber: b.engineNumber, purchaseDate: b.purchaseDate, purchasePrice: b.purchasePrice,
  insuranceProvider: b.insuranceProvider, insurancePolicyNumber: b.insurancePolicyNumber, odometerKm: b.odometerKm, branch: null, notes: b.notes, createdAt: b.createdAt,
  activeAssignments: assignments.filter((a) => a.motorbikeId === b.id && !a.endsAt).map(assignmentDto),
  stats: {
    collectedAllTime: m(bikeCollected(b.id, '0000')), expensesAllTime: m(bikeExpenses(b.id)), netAllTime: m(bikeCollected(b.id, '0000') - bikeExpenses(b.id)),
    collectedThisMonth: m(bikeCollected(b.id)), expensesThisMonth: m(bikeExpenses(b.id, MONTH_START)), openIncidents: incidents.filter((i) => i.motorbikeId === b.id && i.status !== 'RESOLVED').length,
  },
});
const obligationDto = (o) => ({ id: o.id, rider: riderRef(R(o.riderId)), motorbike: bikeOf(o.riderId), periodStart: o.periodStart, periodEnd: o.periodEnd, dueAt: o.dueAt, amountDue: m(o.amountDue), amountAdjusted: m(o.amountAdjusted), amountSettled: m(o.settled), outstanding: m(outstandingOf(o)), status: obStatus(o), waivedReason: o.waivedReason, overdue: outstandingOf(o) > 0 && o.periodStart < TODAY });
const leaveDto = (l) => ({ ...l, rider: riderRef(R(l.riderId)), riderId: undefined });
const sickDto = (s) => ({ ...s, rider: riderRef(R(s.riderId)), riderId: undefined });
const expenseDto = (e) => ({ ...e, motorbikeId: undefined, motorbike: bikeRef(motorbikes.find((b) => b.id === e.motorbikeId)), amount: m(e.amount) });
const scheduleMaintDto = (s) => ({ ...s, motorbikeId: undefined, motorbike: bikeRef(motorbikes.find((b) => b.id === s.motorbikeId)), overdue: !!s.nextDueOn && s.nextDueOn < TODAY });
const recordDto = (r) => ({ ...r, motorbikeId: undefined, motorbike: bikeRef(motorbikes.find((b) => b.id === r.motorbikeId)), labourCost: m(r.labourCost), partsCost: m(r.partsCost), totalCost: m(r.labourCost + r.partsCost) });
const incidentDto = (i) => ({ ...i, riderId: undefined, motorbikeId: undefined, rider: riderRef(R(i.riderId)), motorbike: bikeRef(motorbikes.find((b) => b.id === i.motorbikeId)) });

function register(date) {
  const rows = riders.filter((r) => r.status !== 'TERMINATED').map((r) => {
    const stored = attendance.get(`${date}|${r.id}`);
    let suggested = null;
    if (dow(date) === 0) suggested = 'REST_DAY';
    if (LEAVE_DAYS[r.id] && inRange(date, LEAVE_DAYS[r.id])) suggested = 'APPROVED_LEAVE';
    if (SICK_DAYS[r.id] && inRange(date, SICK_DAYS[r.id])) suggested = 'SICK_OFF';
    if (r.status === 'SUSPENDED') suggested = 'SUSPENDED';
    return { rider: riderRef(r), riderStatus: r.status, motorbike: bikeOf(r.id), status: stored?.status ?? null, suggested, source: stored?.source ?? null, note: stored?.note ?? null, updatedAt: stored?.updatedAt ?? null };
  });
  const counts = { PRESENT: 0, ABSENT: 0, APPROVED_LEAVE: 0, SICK_OFF: 0, REST_DAY: 0, SUSPENDED: 0, UNMARKED: 0 };
  for (const row of rows) counts[row.status ?? 'UNMARKED']++;
  return { date, rows, counts };
}

function dashboard() {
  const todays = obligations.filter((o) => o.periodStart === TODAY);
  const expected = todays.reduce((s, o) => s + Math.max(0, o.amountDue + o.amountAdjusted), 0);
  const collectedToday = payments.filter((p) => p.status === 'APPROVED' && p.paidOn === TODAY).reduce((s, p) => s + p.amount, 0);
  const pend = payments.filter((p) => p.status === 'PENDING');
  const due = todays.filter((o) => o.amountDue + o.amountAdjusted > 0);
  const trend = Array.from({ length: 14 }, (_, i) => {
    const d = addDays(TODAY, i - 13);
    return {
      date: d,
      expected: m(obligations.filter((o) => o.periodStart === d).reduce((s, o) => s + Math.max(0, o.amountDue + o.amountAdjusted), 0)),
      collected: m(payments.filter((p) => p.status === 'APPROVED' && p.paidOn === d).reduce((s, p) => s + p.amount, 0)),
    };
  });
  const monthCollected = payments.filter((p) => p.status === 'APPROVED' && p.paidOn >= MONTH_START).reduce((s, p) => s + p.amount, 0);
  const monthExpenses = expenses.filter((e) => !e.voidedAt && e.expenseDate >= MONTH_START).reduce((s, e) => s + e.amount, 0);
  const monthExpected = obligations.filter((o) => o.periodStart >= MONTH_START && o.periodStart <= TODAY).reduce((s, o) => s + Math.max(0, o.amountDue + o.amountAdjusted), 0);
  const expiring = [];
  for (const b of motorbikes) {
    for (const [kind, date] of [['INSURANCE', b.insuranceExpiry], ['INSPECTION', b.inspectionExpiry]]) {
      const daysLeft = Math.round((new Date(date) - new Date(TODAY)) / 86400000);
      if (daysLeft <= 30) expiring.push({ kind, entityType: 'Motorbike', entityId: b.id, label: `${b.registrationNumber} ${kind.toLowerCase()}`, expiresOn: date, daysLeft });
    }
  }
  for (const r of riders) {
    const daysLeft = Math.round((new Date(r.licenceExpiry) - new Date(TODAY)) / 86400000);
    if (daysLeft <= 30) expiring.push({ kind: 'LICENCE', entityType: 'Rider', entityId: r.id, label: `${r.fullName} driving licence`, expiresOn: r.licenceExpiry, daysLeft });
  }
  expiring.sort((a, b) => a.daysLeft - b.daysLeft);
  return {
    date: TODAY,
    motorbikes: { total: motorbikes.length, active: motorbikes.filter((b) => b.status === 'ACTIVE').length, inactive: motorbikes.filter((b) => b.status === 'INACTIVE').length, underMaintenance: motorbikes.filter((b) => b.status === 'UNDER_MAINTENANCE').length, unassigned: motorbikes.filter((b) => b.status === 'UNASSIGNED').length },
    riders: { total: riders.length, active: riders.filter((r) => r.status === 'ACTIVE').length, onLeave: riders.filter((r) => r.status === 'ON_LEAVE').length, sickOff: riders.filter((r) => r.status === 'SICK_OFF').length, suspended: riders.filter((r) => r.status === 'SUSPENDED').length },
    today: { expected: m(expected), collected: m(collectedToday), pendingCount: pend.length, pendingAmount: m(pend.reduce((s, p) => s + p.amount, 0)), completionRate: due.length ? due.filter((o) => obStatus(o) === 'SETTLED').length / due.length : 0 },
    outstanding: m(riders.reduce((s, r) => s + riderBalance(r.id).owed, 0)),
    month: { collected: m(monthCollected), expenses: m(monthExpenses), netIncome: m(monthCollected - monthExpenses), expected: m(monthExpected) },
    trend,
    recentPayments: [...payments].sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).slice(0, 6).map(paymentItem),
    recentActivity: activity.slice(0, 6),
    pendingLeave: leave.filter((l) => l.status === 'PENDING').map(leaveDto),
    pendingSickOffs: sickOffs.filter((s) => s.status === 'PENDING').map(sickDto),
    maintenanceAlerts: maintenanceSchedules.filter((s) => s.nextDueOn && s.nextDueOn <= addDays(TODAY, 7)).map((s) => ({ scheduleId: s.id, motorbike: bikeRef(motorbikes.find((b) => b.id === s.motorbikeId)), title: s.title, nextDueOn: s.nextDueOn, nextDueKm: s.nextDueKm, overdue: s.nextDueOn < TODAY })),
    expiringDocuments: expiring.slice(0, 6),
    onboarding: { hasMotorbike: true, hasRider: true, hasAssignment: true, hasSchedule: true, hasApprovedPayment: true },
  };
}

// Reports
function reportRange(q) {
  return { from: q.get('from') || MONTH_START, to: q.get('to') || TODAY };
}
function reports(name, q) {
  const { from, to } = reportRange(q);
  const inR = (d) => d >= from && d <= to;
  const approved = payments.filter((p) => p.status === 'APPROVED' && inR(p.paidOn));
  if (name === 'collections') {
    const groupBy = q.get('groupBy') || 'day';
    const key = (d) => (groupBy === 'month' ? `${d.slice(0, 7)}-01` : groupBy === 'week' ? addDays(d, -((dow(d) + 6) % 7)) : d);
    const map = new Map();
    for (let d = from; d <= to; d = addDays(d, 1)) if (!map.has(key(d))) map.set(key(d), { period: key(d), expected: 0, collected: 0, pending: 0, rejected: 0 });
    for (const o of obligations.filter((o) => inR(o.periodStart))) map.get(key(o.periodStart)).expected += Math.max(0, o.amountDue + o.amountAdjusted);
    for (const p of payments.filter((p) => inR(p.paidOn))) {
      const row = map.get(key(p.paidOn));
      if (p.status === 'APPROVED') row.collected += p.amount;
      if (p.status === 'PENDING') row.pending += p.amount;
      if (p.status === 'REJECTED') row.rejected += p.amount;
    }
    const rows = [...map.values()];
    const t = rows.reduce((s, r) => ({ expected: s.expected + r.expected, collected: s.collected + r.collected, pending: s.pending + r.pending, rejected: s.rejected + r.rejected }), { expected: 0, collected: 0, pending: 0, rejected: 0 });
    const fmt = (r) => ({ ...r, expected: m(r.expected), collected: m(r.collected), pending: m(r.pending), rejected: m(r.rejected), completionRate: r.expected ? r.collected / r.expected : null });
    return { from, to, groupBy, rows: rows.map(fmt), totals: fmt(t) };
  }
  if (name === 'rider-performance') {
    return {
      from, to,
      rows: riders.map((r) => {
        const obs = obligations.filter((o) => o.riderId === r.id && inR(o.periodStart));
        const exp = obs.reduce((s, o) => s + Math.max(0, o.amountDue + o.amountAdjusted), 0);
        const col = approved.filter((p) => p.riderId === r.id).reduce((s, p) => s + p.amount, 0);
        return { rider: riderRef(r), motorbike: bikeOf(r.id), expected: m(exp), collected: m(col), outstanding: m(obs.reduce((s, o) => s + outstandingOf(o), 0)), completionRate: exp ? Math.min(1, col / exp) : null, onTimeRate: exp ? Math.min(1, (col / exp) * 0.93) : null, rejectedCount: payments.filter((p) => p.riderId === r.id && p.status === 'REJECTED' && inR(p.paidOn)).length };
      }),
    };
  }
  if (name === 'outstanding') {
    const rows = riders.map((r) => {
      const b = riderBalance(r.id);
      const open = obligations.filter((o) => o.riderId === r.id && outstandingOf(o) > 0 && o.periodStart <= TODAY).sort((a, b) => (a.periodStart < b.periodStart ? -1 : 1));
      const oldest = open[0]?.periodStart ?? null;
      return { rider: riderRef(r), motorbike: bikeOf(r.id), outstanding: m(b.owed), credit: m(b.credit), net: m(b.net), oldestDue: oldest, daysOverdue: oldest ? Math.round((new Date(TODAY) - new Date(oldest)) / 86400000) : 0 };
    }).sort((a, b) => c(b.net) - c(a.net));
    const t = rows.reduce((s, r) => ({ outstanding: s.outstanding + c(r.outstanding), credit: s.credit + c(r.credit), net: s.net + c(r.net) }), { outstanding: 0, credit: 0, net: 0 });
    return { asOf: to, rows, totals: { outstanding: m(t.outstanding), credit: m(t.credit), net: m(t.net) } };
  }
  if (name === 'expenses') {
    const groupBy = q.get('groupBy') || 'category';
    const map = new Map();
    for (const e of expenses.filter((e) => !e.voidedAt && inR(e.expenseDate))) {
      const k = groupBy === 'motorbike' ? e.motorbikeId ?? 'none' : e.category;
      const label = groupBy === 'motorbike' ? motorbikes.find((b) => b.id === e.motorbikeId)?.registrationNumber ?? 'Whole fleet' : e.category.charAt(0) + e.category.slice(1).toLowerCase().replace(/_/g, ' ');
      const row = map.get(k) ?? { key: k, label, amount: 0, count: 0 };
      row.amount += e.amount;
      row.count++;
      map.set(k, row);
    }
    const rows = [...map.values()].sort((a, b) => b.amount - a.amount);
    return { from, to, groupBy, rows: rows.map((r) => ({ ...r, amount: m(r.amount) })), total: m(rows.reduce((s, r) => s + r.amount, 0)) };
  }
  if (name === 'motorbike-profitability') {
    const rows = motorbikes.map((b) => {
      const col = bikeCollected(b.id, from, to);
      const ex = bikeExpenses(b.id, from, to);
      const exp = obligations.filter((o) => inR(o.periodStart) && activeAssignment(o.riderId)?.motorbikeId === b.id).reduce((s, o) => s + Math.max(0, o.amountDue + o.amountAdjusted), 0);
      return { motorbike: bikeRef(b), expected: m(exp), collected: m(col), expenses: m(ex), net: m(col - ex), margin: col ? (col - ex) / col : null };
    });
    const t = rows.reduce((s, r) => ({ expected: s.expected + c(r.expected), collected: s.collected + c(r.collected), expenses: s.expenses + c(r.expenses), net: s.net + c(r.net) }), { expected: 0, collected: 0, expenses: 0, net: 0 });
    return { from, to, rows, totals: { expected: m(t.expected), collected: m(t.collected), expenses: m(t.expenses), net: m(t.net) } };
  }
  if (name === 'net-income') {
    const months = new Map();
    for (let d = from; d <= to; d = addDays(d, 1)) months.set(`${d.slice(0, 7)}-01`, { period: `${d.slice(0, 7)}-01`, collected: 0, expenses: 0 });
    for (const p of approved) months.get(`${p.paidOn.slice(0, 7)}-01`).collected += p.amount;
    for (const e of expenses.filter((e) => !e.voidedAt && inR(e.expenseDate))) months.get(`${e.expenseDate.slice(0, 7)}-01`).expenses += e.amount;
    const rows = [...months.values()].map((r) => ({ period: r.period, collected: m(r.collected), expenses: m(r.expenses), net: m(r.collected - r.expenses) }));
    const t = rows.reduce((s, r) => ({ collected: s.collected + c(r.collected), expenses: s.expenses + c(r.expenses) }), { collected: 0, expenses: 0 });
    return { from, to, rows, totals: { collected: m(t.collected), expenses: m(t.expenses), net: m(t.collected - t.expenses) } };
  }
  if (name === 'payments') return paginate(payments.filter((p) => inR(p.paidOn) && (!q.get('status') || p.status === q.get('status'))).map(paymentItem), q);
  if (name === 'reconciliation') return { checkedObligations: obligations.length, mismatches: [] };
  return null;
}
function toCsv(report) {
  const rows = report.rows ?? report.data ?? [];
  if (!rows.length) return '';
  const flat = rows.map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v && typeof v === 'object' ? v.fullName ?? v.registrationNumber ?? JSON.stringify(v) : v])));
  const cols = Object.keys(flat[0]);
  return [cols.join(','), ...flat.map((r) => cols.map((k) => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
}

// ── http plumbing ───────────────────────────────────────
function paginate(list, q) {
  const page = Math.max(1, Number(q.get('page') || 1));
  const pageSize = Math.min(100, Math.max(1, Number(q.get('pageSize') || 25)));
  return { data: list.slice((page - 1) * pageSize, page * pageSize), meta: { page, pageSize, total: list.length } };
}
const matchQ = (q, ...fields) => {
  const term = (q.get('q') || '').toLowerCase().trim();
  return !term || fields.some((f) => String(f ?? '').toLowerCase().includes(term));
};
class HttpError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    Object.assign(this, { status, code, fields });
  }
}
const notFound = () => new HttpError(404, 'NOT_FOUND', 'We could not find that record.');
const need = (v) => {
  if (!v) throw notFound();
  return v;
};
const requireReason = (body, key = 'reason') => {
  if (!body?.[key] || String(body[key]).trim().length < 3) throw new HttpError(400, 'VALIDATION_FAILED', 'Check the highlighted fields', { [key]: 'Reason must be at least 3 characters' });
};

const routes = [];
const route = (method, pattern, handler) => routes.push({ method, re: new RegExp(`^${pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)')}$`), handler });

// Auth
const authResponse = () => ({ accessToken: 'demo-access-token', expiresIn: 3600, user: owner, mustChangePassword: false });
route('POST', '/auth/login', ({ body, res }) => {
  if (body?.app && body.app !== 'owner') throw new HttpError(401, 'INVALID_CREDENTIALS', 'This demo only has an owner account.');
  res.setHeader('Set-Cookie', 'bm_demo_rt=1; HttpOnly; Path=/; SameSite=Lax; Max-Age=2592000');
  return authResponse();
});
route('POST', '/auth/refresh', ({ req }) => {
  if (!/bm_demo_rt=1/.test(req.headers.cookie ?? '')) throw new HttpError(401, 'UNAUTHENTICATED', 'Please sign in.');
  return authResponse();
});
route('POST', '/auth/logout', ({ res }) => {
  res.setHeader('Set-Cookie', 'bm_demo_rt=; HttpOnly; Path=/; Max-Age=0');
  return null;
});
route('POST', '/auth/logout-all', () => null);
route('POST', '/auth/change-password', () => null);
route('POST', '/auth/forgot-password', () => null);
route('POST', '/auth/reset-password', () => null);
route('POST', '/auth/register-owner', ({ res }) => {
  res.setHeader('Set-Cookie', 'bm_demo_rt=1; HttpOnly; Path=/; SameSite=Lax');
  return authResponse();
});
route('GET', '/auth/me', () => ({ user: owner, memberships: [{ organization: { id: org.id, name: org.name, slug: org.slug, status: org.status, timezone: org.timezone, currency: org.currency }, role: 'OWNER' }], rider: null, platformRole: null }));
route('GET', '/public/status', () => ({ platformName: 'BodaManager', maintenanceMode: false, maintenanceMessage: null }));

// Organisation
route('GET', '/org', () => ({ ...org, usage: { motorbikes: motorbikes.length, riders: riders.length, maxMotorbikes: 25, maxRiders: 30 } }));
route('PATCH', '/org', ({ body }) => (Object.assign(org, body), { ...org, usage: { motorbikes: motorbikes.length, riders: riders.length, maxMotorbikes: 25, maxRiders: 30 } }));
route('PATCH', '/org/settings', ({ body }) => (Object.assign(settings, body), { ...org }));
route('GET', '/org/leave-types', () => leaveTypes);
route('GET', '/org/dashboard', () => dashboard());

// Riders
route('GET', '/org/riders', ({ q }) => {
  let list = riders.filter((r) => matchQ(q, r.fullName, r.phone, r.riderCode, bikeOf(r.id)?.registrationNumber));
  if (q.get('status')) list = list.filter((r) => r.status === q.get('status'));
  if (q.get('assigned')) list = list.filter((r) => !!activeAssignment(r.id) === (q.get('assigned') === 'true'));
  return paginate(list.map(riderItem), q);
});
route('POST', '/org/riders', ({ body }) => {
  const r = { ...body, id: id('rd'), riderCode: `R-${String(riders.length + 1).padStart(3, '0')}`, status: 'ACTIVE', rate: 60000, photoUrl: null, createdAt: new Date().toISOString(), hasLogin: body.createLogin !== false, terminatedOn: null, terminationReason: null };
  riders.push(r);
  log('rider.create', `Added rider ${r.fullName}`, 'Rider', r.id);
  return { rider: riderDetail(r), credentials: r.hasLogin ? { phone: r.phone, temporaryPassword: 'Boda-' + Math.floor(1000 + Math.random() * 9000) } : null };
});
route('GET', '/org/riders/:id', ({ p }) => riderDetail(need(R(p.id))));
route('PATCH', '/org/riders/:id', ({ p, body }) => riderDetail(Object.assign(need(R(p.id)), body)));
route('POST', '/org/riders/:id/status', ({ p, body }) => {
  const r = need(R(p.id));
  r.status = body.status;
  if (body.status === 'TERMINATED') Object.assign(r, { terminatedOn: body.effectiveOn ?? TODAY, terminationReason: body.reason });
  log('rider.status', `${r.fullName} is now ${body.status.toLowerCase().replace('_', ' ')}`, 'Rider', r.id);
  return riderDetail(r);
});
route('POST', '/org/riders/:id/reset-password', ({ p }) => (need(R(p.id)), { temporaryPassword: 'Boda-' + Math.floor(1000 + Math.random() * 9000) }));
route('GET', '/org/riders/:id/payments', ({ p, q }) => paginate(payments.filter((x) => x.riderId === p.id && (!q.get('status') || x.status === q.get('status'))).sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).map(paymentItem), q));
route('GET', '/org/riders/:id/obligations', ({ p, q }) => paginate(obligations.filter((o) => o.riderId === p.id && o.periodStart <= TODAY).sort((a, b) => (a.periodStart < b.periodStart ? 1 : -1)).map(obligationDto), q));
route('GET', '/org/riders/:id/attendance', ({ p, q }) => paginate([...attendance.entries()].filter(([k]) => k.endsWith(`|${p.id}`) && (!q.get('from') || k.split('|')[0] >= q.get('from')) && (!q.get('to') || k.split('|')[0] <= q.get('to'))).map(([k, v]) => ({ id: k, date: k.split('|')[0], status: v.status, source: v.source, note: v.note })).sort((a, b) => (a.date < b.date ? 1 : -1)), q));
route('GET', '/org/riders/:id/leave', ({ p, q }) => paginate(leave.filter((l) => l.riderId === p.id).map(leaveDto), q));
route('GET', '/org/riders/:id/sick-offs', ({ p, q }) => paginate(sickOffs.filter((s) => s.riderId === p.id).map(sickDto), q));
route('GET', '/org/riders/:id/incidents', ({ p, q }) => paginate(incidents.filter((i) => i.riderId === p.id).map(incidentDto), q));
route('GET', '/org/riders/:id/documents', () => []);
route('GET', '/org/riders/:id/activity', ({ p, q }) => paginate(activity.filter((a) => a.entityId === p.id), q));
route('GET', '/org/riders/:id/schedules', ({ p }) => schedules.filter((s) => s.riderId === p.id).map(scheduleDto));
route('POST', '/org/riders/:id/schedules', ({ p, body }) => {
  const r = need(R(p.id));
  for (const s of schedules.filter((s) => s.riderId === r.id && s.active)) Object.assign(s, { active: false, effectiveTo: addDays(body.effectiveFrom ?? TODAY, -1) });
  const s = { id: id('sc'), riderId: r.id, frequency: body.frequency ?? 'DAILY', amount: m(c(body.amount)), restDays: body.restDays ?? [0], weeklyDueDay: body.weeklyDueDay ?? null, customIntervalDays: body.customIntervalDays ?? null, dueTime: body.dueTime ?? '21:00', effectiveFrom: body.effectiveFrom ?? TODAY, effectiveTo: null, notes: body.notes ?? null, active: true, createdAt: new Date().toISOString() };
  schedules.push(s);
  r.rate = c(body.amount);
  log('schedule.create', `Set ${r.fullName}'s target to KES ${Number(body.amount).toLocaleString()}`, 'Rider', r.id);
  return scheduleDto(s);
});

// Motorbikes
const B = (bid) => motorbikes.find((b) => b.id === bid);
route('GET', '/org/motorbikes', ({ q }) => {
  let list = motorbikes.filter((b) => matchQ(q, b.registrationNumber, b.make, b.model));
  if (q.get('status')) list = list.filter((b) => b.status === q.get('status'));
  return paginate(list.map(bikeItem), q);
});
route('POST', '/org/motorbikes', ({ body }) => {
  const b = { ...body, id: id('mb'), status: body.status ?? 'UNASSIGNED', condition: body.condition ?? 'NEW', createdAt: new Date().toISOString(), branch: null };
  motorbikes.push(b);
  log('motorbike.create', `Added motorbike ${b.registrationNumber}`, 'Motorbike', b.id);
  return bikeDetail(b);
});
route('GET', '/org/motorbikes/:id', ({ p }) => bikeDetail(need(B(p.id))));
route('PATCH', '/org/motorbikes/:id', ({ p, body }) => bikeDetail(Object.assign(need(B(p.id)), body)));
route('POST', '/org/motorbikes/:id/status', ({ p, body }) => bikeDetail(Object.assign(need(B(p.id)), { status: body.status })));
route('GET', '/org/motorbikes/:id/assignments', ({ p, q }) => paginate(assignments.filter((a) => a.motorbikeId === p.id).map(assignmentDto), q));
route('GET', '/org/motorbikes/:id/payments', ({ p, q }) => paginate(payments.filter((x) => x.motorbike?.id === p.id).sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1)).map(paymentItem), q));
route('GET', '/org/motorbikes/:id/maintenance', ({ p, q }) => paginate(maintenanceRecords.filter((r) => r.motorbikeId === p.id).map(recordDto), q));
route('GET', '/org/motorbikes/:id/expenses', ({ p, q }) => paginate(expenses.filter((e) => e.motorbikeId === p.id).map(expenseDto), q));
route('GET', '/org/motorbikes/:id/incidents', ({ p, q }) => paginate(incidents.filter((i) => i.motorbikeId === p.id).map(incidentDto), q));
route('GET', '/org/motorbikes/:id/documents', () => []);
route('GET', '/org/motorbikes/:id/performance', ({ p, q }) => {
  const { from, to } = reportRange(q);
  const series = [];
  for (let d = from; d <= to; d = addDays(d, 1)) series.push({ date: d, collected: m(bikeCollected(p.id, d, d)), expenses: m(bikeExpenses(p.id, d, d)) });
  const col = bikeCollected(p.id, from, to);
  const ex = bikeExpenses(p.id, from, to);
  return { from, to, expected: m(col), collected: m(col), expenses: m(ex), net: m(col - ex), series };
});

// Assignments
route('GET', '/org/assignments', ({ q }) => {
  let list = assignments;
  if (q.get('active') === 'true') list = list.filter((a) => !a.endsAt);
  if (q.get('active') === 'false') list = list.filter((a) => !!a.endsAt);
  if (q.get('riderId')) list = list.filter((a) => a.riderId === q.get('riderId'));
  if (q.get('motorbikeId')) list = list.filter((a) => a.motorbikeId === q.get('motorbikeId'));
  return paginate(list.map(assignmentDto), q);
});
route('POST', '/org/assignments', ({ body }) => {
  const existing = activeAssignment(body.riderId);
  if (existing && !body.replaceExisting) throw new HttpError(409, 'RIDER_ALREADY_ASSIGNED', 'This rider already has a bike. Turn on "Replace current bike" to reassign.');
  if (existing) Object.assign(existing, { endsAt: new Date().toISOString(), endedReason: 'Reassigned' });
  const a = { id: id('as'), riderId: body.riderId, motorbikeId: body.motorbikeId, type: body.type ?? 'PERMANENT', startsAt: body.startsAt ?? new Date().toISOString(), endsAt: null, plannedEndAt: body.plannedEndAt ?? null, endedReason: null, notes: body.notes ?? null, createdByName: owner.fullName };
  assignments.push(a);
  const bike = B(body.motorbikeId);
  if (bike && bike.status === 'UNASSIGNED') bike.status = 'ACTIVE';
  log('assignment.create', `Assigned ${bike?.registrationNumber} to ${R(body.riderId)?.fullName}`, 'Assignment', a.id);
  return assignmentDto(a);
});
route('POST', '/org/assignments/:id/end', ({ p, body }) => {
  requireReason(body);
  const a = need(assignments.find((x) => x.id === p.id));
  Object.assign(a, { endsAt: body.endsAt ?? new Date().toISOString(), endedReason: body.reason });
  return assignmentDto(a);
});

// Obligations
route('GET', '/org/obligations', ({ q }) => {
  let list = obligations.filter((o) => o.periodStart <= TODAY);
  if (q.get('date')) list = list.filter((o) => o.periodStart === q.get('date'));
  if (q.get('from')) list = list.filter((o) => o.periodStart >= q.get('from'));
  if (q.get('to')) list = list.filter((o) => o.periodStart <= q.get('to'));
  if (q.get('riderId')) list = list.filter((o) => o.riderId === q.get('riderId'));
  if (q.get('status')) list = list.filter((o) => obStatus(o) === q.get('status'));
  return paginate(list.map(obligationDto), q);
});

// Payments
const P = (pid) => payments.find((x) => x.id === pid);
const filterPayments = (q) => {
  let list = [...payments].sort((a, b) => (a.submittedAt < b.submittedAt ? 1 : -1));
  const status = q.get('status');
  if (status) list = list.filter((p) => status.split(',').includes(p.status));
  for (const k of ['riderId', 'method']) if (q.get(k)) list = list.filter((p) => p[k] === q.get(k));
  if (q.get('motorbikeId')) list = list.filter((p) => p.motorbike?.id === q.get('motorbikeId'));
  if (q.get('from')) list = list.filter((p) => p.paidOn >= q.get('from'));
  if (q.get('to')) list = list.filter((p) => p.paidOn <= q.get('to'));
  return list.filter((p) => matchQ(q, R(p.riderId).fullName, p.transactionReference, p.receiptNumber));
};
route('GET', '/org/payments', ({ q }) => paginate(filterPayments(q).map(paymentItem), q));
route('GET', '/org/payments/summary', ({ q }) => {
  const { from, to } = { from: q.get('from') || '0000-01-01', to: q.get('to') || TODAY };
  const byStatus = Object.fromEntries(['PENDING', 'APPROVED', 'REJECTED', 'DISPUTED', 'REVERSED'].map((s) => {
    const list = payments.filter((p) => p.status === s && p.paidOn >= from && p.paidOn <= to);
    return [s, { count: list.length, amount: m(list.reduce((t, p) => t + p.amount, 0)) }];
  }));
  return { from, to, byStatus };
});
route('GET', '/org/payments/:id', ({ p }) => paymentDetail(need(P(p.id))));
route('POST', '/org/payments', ({ body }) => {
  const r = need(R(body.riderId));
  const pay = { id: id('pm'), riderId: r.id, motorbike: bikeOf(r.id), amount: c(body.amount), method: body.method, transactionReference: body.transactionReference || null, note: body.note || null, paidOn: body.paidOn || TODAY, status: 'APPROVED', source: 'OWNER_RECORDED', submittedAt: new Date().toISOString(), reviewedAt: new Date().toISOString(), reviewedByName: owner.fullName, rejectionReason: null, receiptNumber: null };
  settle(pay);
  payments.push(pay);
  log('payment.record', `Recorded KES ${Number(body.amount).toLocaleString()} from ${r.fullName}`, 'Payment', pay.id);
  return paymentDetail(pay);
});
function approve(pay) {
  if (!['PENDING', 'DISPUTED'].includes(pay.status)) throw new HttpError(409, 'PAYMENT_ALREADY_PROCESSED', 'This payment was already handled by someone else.');
  Object.assign(pay, { status: 'APPROVED', reviewedAt: new Date().toISOString(), reviewedByName: owner.fullName, rejectionReason: null });
  for (const d of pay.disputes ?? []) Object.assign(d, { status: 'RESOLVED_APPROVED', resolvedAt: new Date().toISOString() });
  settle(pay);
  log('payment.approve', `Approved KES ${(pay.amount / 100).toLocaleString()} from ${R(pay.riderId).fullName}`, 'Payment', pay.id);
  notifications.forEach((n) => n.type === 'payment.declared' && (n.readAt ??= new Date().toISOString()));
}
route('POST', '/org/payments/:id/approve', ({ p }) => {
  const pay = need(P(p.id));
  approve(pay);
  return paymentDetail(pay);
});
route('POST', '/org/payments/:id/reject', ({ p, body }) => {
  requireReason(body);
  const pay = need(P(p.id));
  if (pay.status !== 'PENDING') throw new HttpError(409, 'PAYMENT_ALREADY_PROCESSED', 'This payment was already handled by someone else.');
  Object.assign(pay, { status: 'REJECTED', reviewedAt: new Date().toISOString(), reviewedByName: owner.fullName, rejectionReason: body.reason });
  log('payment.reject', `Rejected KES ${(pay.amount / 100).toLocaleString()} from ${R(pay.riderId).fullName}`, 'Payment', pay.id);
  return paymentDetail(pay);
});
route('POST', '/org/payments/bulk-approve', ({ body }) => ({
  results: (body.ids ?? []).map((pid) => {
    try {
      approve(need(P(pid)));
      return { id: pid, ok: true };
    } catch (e) {
      return { id: pid, ok: false, code: e.code, message: e.message };
    }
  }),
}));
route('POST', '/org/payments/:id/uphold-rejection', ({ p, body }) => {
  const pay = need(P(p.id));
  pay.status = 'REJECTED';
  for (const d of pay.disputes ?? []) Object.assign(d, { status: 'RESOLVED_UPHELD', resolution: body.resolution ?? null, resolvedAt: new Date().toISOString() });
  return paymentDetail(pay);
});
route('POST', '/org/payments/:id/reverse', ({ p, body }) => {
  requireReason(body);
  const pay = need(P(p.id));
  for (const a of pay.allocations ?? []) {
    const o = obligations.find((x) => x.id === a.obligationId);
    if (o) o.settled -= c(a.amount);
    a.reversedAt = new Date().toISOString();
  }
  Object.assign(pay, { status: 'REVERSED', reversedAt: new Date().toISOString(), reversalReason: body.reason, unallocated: 0 });
  return paymentDetail(pay);
});
route('POST', '/org/obligations/:id/adjustments', ({ p, body }) => {
  const o = need(obligations.find((x) => x.id === p.id));
  const amt = c(body.amount);
  o.amountAdjusted += ['WAIVER', 'CORRECTION_CREDIT'].includes(body.type) ? -amt : amt;
  if (body.type === 'WAIVER') o.waivedReason = body.reason;
  return obligationDto(o);
});

// Attendance
route('GET', '/org/attendance', ({ q }) => register(q.get('date') || TODAY));
route('PUT', '/org/attendance', ({ body }) => {
  for (const e of body.entries ?? []) attendance.set(`${body.date}|${e.riderId}`, { status: e.status, source: 'MANUAL', note: e.note ?? null, updatedAt: new Date().toISOString() });
  log('attendance.mark', `Marked attendance for ${(body.entries ?? []).length} riders`, 'Attendance', null);
  return register(body.date);
});
route('GET', '/org/attendance/summary', ({ q }) => {
  const { from, to } = { from: q.get('from') || addDays(TODAY, -29), to: q.get('to') || TODAY };
  return {
    from, to,
    rows: riders.map((r) => {
      const v = [...attendance.entries()].filter(([k]) => k.endsWith(`|${r.id}`) && k.split('|')[0] >= from && k.split('|')[0] <= to).map(([, x]) => x.status);
      const n = (s) => v.filter((x) => x === s).length;
      const worked = n('PRESENT') + n('ABSENT');
      return { rider: riderRef(r), present: n('PRESENT'), absent: n('ABSENT'), leave: n('APPROVED_LEAVE'), sickOff: n('SICK_OFF'), restDays: n('REST_DAY'), suspended: n('SUSPENDED'), rate: worked ? n('PRESENT') / worked : null };
    }),
  };
});

// Leave and sick-off
const decide = (list, kind) => {
  route('GET', `/org/${kind}`, ({ q }) => paginate(list.filter((x) => !q.get('status') || q.get('status').split(',').includes(x.status)).sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).map(kind === 'leave' ? leaveDto : sickDto), q));
  route('POST', `/org/${kind}/:id/approve`, ({ p, body }) => {
    const x = need(list.find((y) => y.id === p.id));
    if (!['PENDING', 'CLARIFICATION_REQUESTED'].includes(x.status)) throw new HttpError(409, 'INVALID_TRANSITION', 'This request was already decided.');
    Object.assign(x, { status: 'APPROVED', decidedByName: owner.fullName, decidedAt: new Date().toISOString(), decisionNote: body?.note ?? null });
    log(`${kind}.approve`, `Approved ${kind === 'leave' ? 'leave' : 'sick-off'} for ${R(x.riderId).fullName}`, kind, x.id);
    return kind === 'leave' ? leaveDto(x) : sickDto(x);
  });
  route('POST', `/org/${kind}/:id/reject`, ({ p, body }) => {
    requireReason(body);
    const x = need(list.find((y) => y.id === p.id));
    Object.assign(x, { status: 'REJECTED', decidedByName: owner.fullName, decidedAt: new Date().toISOString(), decisionNote: body.reason });
    return kind === 'leave' ? leaveDto(x) : sickDto(x);
  });
};
decide(leave, 'leave');
decide(sickOffs, 'sick-offs');
route('POST', '/org/sick-offs/:id/request-clarification', ({ p, body }) => {
  requireReason(body, 'note');
  return sickDto(Object.assign(need(sickOffs.find((s) => s.id === p.id)), { status: 'CLARIFICATION_REQUESTED', clarificationNote: body.note }));
});
route('POST', '/org/sick-offs/:id/record-return', ({ p, body }) => sickDto(Object.assign(need(sickOffs.find((s) => s.id === p.id)), { status: 'CLOSED', actualReturnDate: body.actualReturnDate ?? TODAY })));

// Fleet ops
route('GET', '/org/maintenance/schedules', ({ q }) => paginate(maintenanceSchedules.map(scheduleMaintDto), q));
route('POST', '/org/maintenance/schedules', ({ body }) => {
  const s = { id: id('ms'), isActive: true, lastServiceOn: null, lastServiceKm: null, nextDueOn: body.intervalDays ? addDays(TODAY, body.intervalDays) : null, nextDueKm: null, ...body };
  maintenanceSchedules.push(s);
  return scheduleMaintDto(s);
});
route('GET', '/org/maintenance/alerts', () => maintenanceSchedules.filter((s) => s.nextDueOn && s.nextDueOn <= addDays(TODAY, 14)).map((s) => ({ scheduleId: s.id, motorbike: bikeRef(B(s.motorbikeId)), title: s.title, nextDueOn: s.nextDueOn, nextDueKm: s.nextDueKm, overdue: s.nextDueOn < TODAY })));
route('GET', '/org/maintenance/records', ({ q }) => paginate(maintenanceRecords.filter((r) => (!q.get('motorbikeId') || r.motorbikeId === q.get('motorbikeId')) && (!q.get('status') || r.status === q.get('status'))).sort((a, b) => (a.serviceDate < b.serviceDate ? 1 : -1)).map(recordDto), q));
route('POST', '/org/maintenance/records', ({ body }) => {
  const parts = (body.parts ?? []).map((x) => ({ id: id('pt'), name: x.name, quantity: x.quantity, unitCost: m(c(x.unitCost)) }));
  const partsCost = body.partsCost !== undefined ? c(body.partsCost) : parts.reduce((s, x) => s + c(x.unitCost) * x.quantity, 0);
  const r = { id: id('mr'), scheduleId: body.scheduleId ?? null, type: body.type, status: body.status ?? 'COMPLETED', title: body.title, description: body.description ?? null, serviceDate: body.serviceDate ?? TODAY, odometerKm: body.odometerKm ?? null, mechanicName: body.mechanicName ?? null, mechanicPhone: body.mechanicPhone ?? null, garage: body.garage ?? null, labourCost: c(body.labourCost), partsCost, parts, downtimeStart: null, downtimeEnd: null, expenseId: null, recordedByName: owner.fullName, createdAt: new Date().toISOString(), motorbikeId: body.motorbikeId };
  maintenanceRecords.push(r);
  if (r.labourCost + r.partsCost > 0) {
    const e = { id: id('ex'), motorbikeId: r.motorbikeId, category: 'MAINTENANCE', description: r.title, amount: r.labourCost + r.partsCost, expenseDate: r.serviceDate, receiptFileId: null, recordedByName: owner.fullName, voidedAt: null, voidReason: null, createdAt: new Date().toISOString() };
    expenses.push(e);
    r.expenseId = e.id;
  }
  return recordDto(r);
});
route('PATCH', '/org/maintenance/records/:id', ({ p, body }) => {
  const r = need(maintenanceRecords.find((x) => x.id === p.id));
  Object.assign(r, body);
  if (body.status === 'COMPLETED') r.downtimeEnd = new Date().toISOString();
  return recordDto(r);
});
route('GET', '/org/expenses', ({ q }) => {
  let list = [...expenses].sort((a, b) => (a.expenseDate < b.expenseDate ? 1 : -1));
  if (q.get('category')) list = list.filter((e) => e.category === q.get('category'));
  if (q.get('motorbikeId')) list = list.filter((e) => e.motorbikeId === q.get('motorbikeId'));
  if (q.get('from')) list = list.filter((e) => e.expenseDate >= q.get('from'));
  if (q.get('to')) list = list.filter((e) => e.expenseDate <= q.get('to'));
  return paginate(list.filter((e) => matchQ(q, e.description)).map(expenseDto), q);
});
route('POST', '/org/expenses', ({ body }) => {
  const e = { id: id('ex'), motorbikeId: body.motorbikeId || null, category: body.category, description: body.description, amount: c(body.amount), expenseDate: body.expenseDate ?? TODAY, receiptFileId: body.receiptFileId ?? null, recordedByName: owner.fullName, voidedAt: null, voidReason: null, createdAt: new Date().toISOString() };
  expenses.push(e);
  log('expense.create', `Recorded expense: ${e.description}`, 'Expense', e.id);
  return expenseDto(e);
});
route('POST', '/org/expenses/:id/void', ({ p, body }) => {
  requireReason(body);
  return expenseDto(Object.assign(need(expenses.find((e) => e.id === p.id)), { voidedAt: new Date().toISOString(), voidReason: body.reason }));
});
route('GET', '/org/incidents', ({ q }) => {
  let list = [...incidents].sort((a, b) => (a.occurredAt < b.occurredAt ? 1 : -1));
  for (const k of ['status', 'type', 'severity', 'riderId', 'motorbikeId']) if (q.get(k)) list = list.filter((i) => i[k] === q.get(k));
  return paginate(list.map(incidentDto), q);
});
route('POST', '/org/incidents', ({ body }) => {
  const i = { id: id('in'), riderId: body.riderId || null, motorbikeId: body.motorbikeId || null, type: body.type, severity: body.severity ?? 'MEDIUM', status: 'OPEN', occurredAt: body.occurredAt ?? new Date().toISOString(), location: body.location ?? null, description: body.description, actionTaken: body.actionTaken ?? null, costAmount: body.costAmount ?? null, reportedByName: owner.fullName, resolvedAt: null, createdAt: new Date().toISOString() };
  incidents.push(i);
  return incidentDto(i);
});
route('PATCH', '/org/incidents/:id', ({ p, body }) => {
  const i = need(incidents.find((x) => x.id === p.id));
  Object.assign(i, body);
  if (body.status === 'RESOLVED') i.resolvedAt = new Date().toISOString();
  return incidentDto(i);
});

// Reports
route('GET', '/org/reports/:name', ({ p, q, res }) => {
  const r = reports(p.name, q);
  if (!r) throw notFound();
  if (q.get('format') === 'csv') {
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${p.name}.csv"` });
    res.end(toCsv(r));
    return undefined;
  }
  return r;
});

// Communication
route('GET', '/org/notifications', ({ q }) => ({ ...paginate([...notifications].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)), q), unread: notifications.filter((n) => !n.readAt).length }));
route('POST', '/org/notifications/read-all', () => (notifications.forEach((n) => (n.readAt ??= new Date().toISOString())), null));
route('POST', '/org/notifications/:id/read', ({ p }) => ((need(notifications.find((n) => n.id === p.id)).readAt ??= new Date().toISOString()), null));
route('GET', '/org/announcements', ({ q }) => paginate([...announcements].sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1)), q));
route('POST', '/org/announcements', ({ body }) => {
  const a = { id: id('an'), title: body.title, body: body.body, publishedAt: new Date().toISOString(), createdByName: owner.fullName };
  announcements.push(a);
  return a;
});
route('GET', '/org/audit-logs', ({ q }) => paginate(activity.map((a) => ({ id: a.id, createdAt: a.at, action: a.action, entityType: a.entityType, entityId: a.entityId, actorName: a.actorName, actorRole: 'OWNER', before: null, after: null, ip: '127.0.0.1' })), q));
route('GET', '/org/files/:id/url', () => ({ url: 'about:blank', expiresAt: new Date(Date.now() + 300000).toISOString() }));
route('GET', '/org/payments/:id/receipt', ({ res }) => {
  res.writeHead(200, { 'Content-Type': 'text/plain' });
  res.end('Receipt PDFs are generated by the real API. This is the demo server.');
  return undefined;
});

// ── server ──────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const path = url.pathname.replace(/^\/api\/v1/, '');
  const requestId = randomUUID().slice(0, 8);
  let body = null;
  if (!['GET', 'HEAD'].includes(req.method)) {
    const chunks = [];
    for await (const ch of req) chunks.push(ch);
    const raw = Buffer.concat(chunks).toString();
    try {
      body = raw ? JSON.parse(raw) : {};
    } catch {
      body = {};
    }
  }
  try {
    for (const r of routes) {
      if (r.method !== req.method) continue;
      const mt = r.re.exec(path);
      if (!mt) continue;
      const out = await r.handler({ req, res, body, q: url.searchParams, p: mt.groups ?? {} });
      if (out === undefined) return; // handler wrote the response
      if (out === null) {
        res.writeHead(204, { 'X-Request-Id': requestId });
        return res.end();
      }
      res.writeHead(200, { 'Content-Type': 'application/json', 'X-Request-Id': requestId });
      return res.end(JSON.stringify(out));
    }
    throw notFound();
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { 'Content-Type': 'application/json', 'X-Request-Id': requestId });
    res.end(JSON.stringify({ error: { code: e.code ?? 'INTERNAL_ERROR', message: e.message ?? 'Something went wrong', details: e.fields ? { fields: e.fields } : undefined, requestId } }));
  } finally {
    if (process.env.DEMO_API_LOG) console.log(req.method, path, res.statusCode);
  }
});
server.listen(PORT, () => console.log(`[demo-api] BodaManager demo API on http://localhost:${PORT}/api/v1 (in-memory, resets on restart)`));

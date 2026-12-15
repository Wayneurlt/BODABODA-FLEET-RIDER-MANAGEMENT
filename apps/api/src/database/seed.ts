/* eslint-disable no-console */
/**
 * Development/demo seed. Builds realistic history by driving the real services with a pinned
 * clock that walks forward day by day, so every balance, receipt and audit row is produced by
 * the same code paths production uses. Refuses to run in production. Idempotent: an existing
 * seeded organisation is left untouched.
 *
 *   npm run seed -w @bodamanager/api
 */
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { addDays, orgToday, zonedDateTimeToInstant, type DateOnly } from '@bodamanager/shared';
import {
  applyLeaveSchema,
  attendanceUpsertSchema,
  createAssignmentSchema,
  createMotorbikeSchema,
  createRiderSchema,
  createScheduleSchema,
  declarePaymentSchema,
  expenseSchema,
  incidentSchema,
  maintenanceRecordSchema,
  maintenanceScheduleSchema,
  recordPaymentSchema,
  reportSickOffSchema,
} from '@bodamanager/validation';
import { AppModule } from '../app.module';
import { SYSTEM_META, type RiderContext, type TenantContext } from '../common/context';
import { ClockService, PrismaService } from '../common/prisma.service';
import { env } from '../config/env';
import { AssignmentsService } from '../modules/assignments/assignments.service';
import { AttendanceService } from '../modules/attendance/attendance.service';
import { FleetOpsService } from '../modules/fleet-ops/fleet-ops.service';
import { LeaveService } from '../modules/leave/leave.service';
import { MotorbikesService } from '../modules/motorbikes/motorbikes.service';
import { OrganizationService } from '../modules/organization/organization.service';
import { PaymentsService } from '../modules/payments/payments.service';
import { RemittanceService } from '../modules/remittance/remittance.service';
import { RidersService } from '../modules/riders/riders.service';
import { LedgerService } from '../services/ledger.service';
import { hashPassword, OrgFactoryService } from '../services/org-factory.service';

const TZ = 'Africa/Nairobi';
const HISTORY_DAYS = 30;

const PLANS = [
  { code: 'STARTER', name: 'Starter', description: 'Up to 10 motorbikes', monthly: '1500.00', maxMotorbikes: 10, sortOrder: 1 },
  { code: 'GROWTH', name: 'Growth', description: 'Up to 30 motorbikes', monthly: '3500.00', maxMotorbikes: 30, sortOrder: 2 },
  { code: 'FLEET', name: 'Fleet', description: 'Unlimited motorbikes', monthly: '7500.00', maxMotorbikes: null, sortOrder: 3 },
];

/** Deterministic PRNG so re-seeding a fresh database gives the same story. */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x1_0000_0000;
  };
}
const rand = rng(20261214);
const ALNUM = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789';
const mpesaCode = () => 'S' + Array.from({ length: 9 }, () => ALNUM[Math.floor(rand() * ALNUM.length)]).join('');

interface Kit {
  prisma: PrismaService;
  clock: ClockService;
  factory: OrgFactoryService;
  riders: RidersService;
  bikes: MotorbikesService;
  assignments: AssignmentsService;
  remittance: RemittanceService;
  payments: PaymentsService;
  leave: LeaveService;
  attendance: AttendanceService;
  ops: FleetOpsService;
  orgs: OrganizationService;
  ledger: LedgerService;
}

async function main(): Promise<void> {
  const config = env();
  if (config.NODE_ENV === 'production') throw new Error('Refusing to seed a production environment');
  process.env.JOBS_ENABLED = 'false';

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  const kit: Kit = {
    prisma: app.get(PrismaService),
    clock: app.get(ClockService),
    factory: app.get(OrgFactoryService),
    riders: app.get(RidersService),
    bikes: app.get(MotorbikesService),
    assignments: app.get(AssignmentsService),
    remittance: app.get(RemittanceService),
    payments: app.get(PaymentsService),
    leave: app.get(LeaveService),
    attendance: app.get(AttendanceService),
    ops: app.get(FleetOpsService),
    orgs: app.get(OrganizationService),
    ledger: app.get(LedgerService),
  };
  try {
    const passwordHash = await hashPassword(config.SEED_DEFAULT_PASSWORD);
    await seedPlans(kit);
    await seedAdmin(kit, config.SEED_ADMIN_EMAIL, passwordHash);
    await seedKariuki(kit, passwordHash);
    await seedMombasa(kit, passwordHash);
    console.log(`\nSeed complete. Password for every seeded account: ${config.SEED_DEFAULT_PASSWORD}`);
    console.log(`  Admin  ${config.SEED_ADMIN_EMAIL}`);
    console.log('  Owner  +254700000001 (Kariuki Boda Ventures), +254700000002 (Mombasa Riders Co.)');
    console.log('  Riders +254711000001 … +254711000006');
  } finally {
    kit.clock.set(null);
    await app.close();
  }
}

async function seedPlans({ prisma }: Kit): Promise<void> {
  for (const p of PLANS) {
    const annual = (Number(p.monthly) * 10).toFixed(2);
    await prisma.subscriptionPlan.upsert({
      where: { code: p.code },
      create: { code: p.code, name: p.name, description: p.description, monthlyPrice: p.monthly, annualPrice: annual, maxMotorbikes: p.maxMotorbikes, trialDays: 14, sortOrder: p.sortOrder },
      update: {},
    });
  }
  console.log('Plans: STARTER, GROWTH, FLEET');
}

async function seedAdmin({ prisma }: Kit, email: string, passwordHash: string): Promise<void> {
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    console.log(`Admin ${email} already exists`);
    return;
  }
  await prisma.user.create({ data: { email, fullName: 'Platform Administrator', passwordHash, platformRole: 'SUPER_ADMIN', mustChangePassword: false } });
  console.log(`Admin ${email} created`);
}

/** Pin the clock to a local wall-clock time on a business date. */
function at(kit: Kit, date: DateOnly, time: string): void {
  kit.clock.set(zonedDateTimeToInstant(date, time, TZ));
}

async function createOrg(kit: Kit, name: string, ownerName: string, ownerPhone: string, ownerEmail: string, planCode: string, passwordHash: string) {
  const plan = await kit.prisma.subscriptionPlan.findUniqueOrThrow({ where: { code: planCode } });
  const { org, owner } = await kit.prisma.tx((tx) =>
    kit.factory.create(tx, {
      name,
      timezone: TZ,
      owner: { fullName: ownerName, phone: ownerPhone, email: ownerEmail, passwordHash, mustChangePassword: false },
      plan,
      billingCycle: 'MONTHLY',
      trialDays: 0,
    }),
  );
  const ctx: TenantContext = { kind: 'org', organizationId: org.id, userId: owner.id, role: 'OWNER', timezone: TZ, currency: 'KES', meta: SYSTEM_META };
  return ctx;
}

async function riderCtx(kit: Kit, owner: TenantContext, riderId: string): Promise<RiderContext> {
  const r = await kit.prisma.rider.findUniqueOrThrow({ where: { id: riderId } });
  return { kind: 'rider', organizationId: owner.organizationId, riderId, userId: r.userId!, timezone: TZ, currency: 'KES', riderStatus: r.status, meta: SYSTEM_META };
}

/** Riders get the shared seed password instead of a one-time temporary one. */
async function setRiderPassword(kit: Kit, riderId: string, passwordHash: string): Promise<void> {
  const r = await kit.prisma.rider.findUniqueOrThrow({ where: { id: riderId } });
  await kit.prisma.user.update({ where: { id: r.userId! }, data: { passwordHash, mustChangePassword: false } });
}

async function declareAndMaybeApprove(
  kit: Kit,
  owner: TenantContext,
  rider: RiderContext,
  day: DateOnly,
  amount: string,
  outcome: 'approve' | 'reject' | 'pending',
  rejectReason?: string,
): Promise<string> {
  at(kit, day, '19:30');
  const payment = await kit.payments.declare(rider, declarePaymentSchema.parse({ amount, method: 'MPESA', transactionReference: mpesaCode(), paidOn: day }));
  at(kit, day, '20:45');
  if (outcome === 'approve') await kit.payments.approve(owner, payment.id, null);
  if (outcome === 'reject') await kit.payments.reject(owner, payment.id, rejectReason ?? 'No matching M-Pesa transaction found');
  return payment.id;
}

// ── Kariuki Boda Ventures (main demo tenant) ─────────────

const KARIUKI_BIKES = [
  { registrationNumber: 'KMFA 101A', make: 'Bajaj', model: 'Boxer BM150', year: 2023, colour: 'Red', odometerKm: 18_400 },
  { registrationNumber: 'KMFB 202B', make: 'TVS', model: 'HLX 125', year: 2022, colour: 'Blue', odometerKm: 26_900 },
  { registrationNumber: 'KMFC 303C', make: 'Honda', model: 'Ace CB125', year: 2024, colour: 'Black', odometerKm: 7_200 },
  { registrationNumber: 'KMFD 404D', make: 'Haojue', model: 'HJ125-7', year: 2023, colour: 'Red', odometerKm: 15_100 },
  { registrationNumber: 'KMFE 505E', make: 'Skygo', model: 'SG150-K', year: 2022, colour: 'Black', odometerKm: 31_500 },
  { registrationNumber: 'KMFF 606F', make: 'Bajaj', model: 'Boxer BM150', year: 2024, colour: 'Blue', odometerKm: 4_800 },
  { registrationNumber: 'KMFG 707G', make: 'TVS', model: 'HLX 125', year: 2021, colour: 'Red', odometerKm: 42_300 },
];

const KARIUKI_RIDERS = [
  { fullName: 'Brian Otieno', nationalId: '31245678', area: 'Kawangware', rate: '500.00', kin: 'Mary Otieno' },
  { fullName: 'Kevin Mwangi', nationalId: '29876543', area: 'Kangemi', rate: '600.00', kin: 'Jane Wanjiru' },
  { fullName: 'Dennis Kiprotich', nationalId: '33456712', area: 'Githurai', rate: '450.00', kin: 'Ruth Chebet' },
  { fullName: 'Samuel Mutua', nationalId: '30765432', area: 'Kayole', rate: '500.00', kin: 'Agnes Mwikali' },
  { fullName: 'Peter Njoroge', nationalId: '28654321', area: 'Rongai', rate: '400.00', kin: 'Lucy Wairimu' },
  { fullName: 'Collins Ochieng', nationalId: '32567890', area: 'Kibera', rate: '550.00', kin: 'Grace Akinyi' },
];

async function seedKariuki(kit: Kit, passwordHash: string): Promise<void> {
  if (await kit.prisma.user.findUnique({ where: { phone: '+254700000001' } })) {
    console.log('Kariuki Boda Ventures already seeded');
    return;
  }
  const today = orgToday(TZ);
  const start = addDays(today, -HISTORY_DAYS);
  at(kit, start, '08:00');
  const owner = await createOrg(kit, 'Kariuki Boda Ventures', 'Grace Kariuki', '+254700000001', 'grace@kariukiboda.co.ke', 'GROWTH', passwordHash);

  const bikeIds: string[] = [];
  for (const [i, b] of KARIUKI_BIKES.entries()) {
    const created = await kit.bikes.create(
      owner,
      createMotorbikeSchema.parse({
        ...b,
        insuranceProvider: 'Jubilee Insurance',
        insurancePolicyNumber: `JUB-MC-${4400 + i}`,
        // One insurance expiring soon and one inspection overdue, so the dashboard has alerts.
        insuranceExpiry: addDays(today, i === 1 ? 9 : 200 + i * 10),
        inspectionExpiry: addDays(today, i === 4 ? -3 : 150 + i * 7),
        purchaseDate: addDays(today, -400 - i * 30),
        purchasePrice: '145000.00',
      }),
    );
    bikeIds.push(created.id);
  }

  const riderIds: string[] = [];
  for (const [i, r] of KARIUKI_RIDERS.entries()) {
    const { rider } = await kit.riders.create(
      owner,
      createRiderSchema.parse({
        fullName: r.fullName,
        phone: `+25471100000${i + 1}`,
        nationalId: r.nationalId,
        dateOfBirth: `199${i}-0${(i % 9) + 1}-15`,
        emergencyContactName: r.kin,
        emergencyContactPhone: `+25472200000${i + 1}`,
        emergencyContactRelation: i % 2 ? 'Sister' : 'Mother',
        residentialArea: r.area,
        employedOn: start,
        licenceNumber: `DL-${r.nationalId.slice(0, 6)}`,
        licenceClass: 'A2',
        licenceExpiry: addDays(today, i === 2 ? 20 : 500),
        createLogin: true,
      }),
    );
    await setRiderPassword(kit, rider.id, passwordHash);
    riderIds.push(rider.id);
    await kit.assignments.create(owner, createAssignmentSchema.parse({ riderId: rider.id, motorbikeId: bikeIds[i]!, startsAt: kit.clock.now().toISOString() }));
    await kit.remittance.createSchedule(owner, rider.id, createScheduleSchema.parse({ frequency: 'DAILY', amount: r.rate, restDays: [0], dueTime: '21:00', effectiveFrom: start }));
  }
  const riders = await Promise.all(riderIds.map((id) => riderCtx(kit, owner, id)));
  const [brian, kevin, dennis, samuel, peter, collins] = riders as [RiderContext, RiderContext, RiderContext, RiderContext, RiderContext, RiderContext];
  const rate = (i: number) => KARIUKI_RIDERS[i]!.rate;

  // Kevin's approved annual leave: days -20 … -18 (applied and approved in advance).
  const annual = await kit.prisma.leaveType.findFirstOrThrow({ where: { organizationId: owner.organizationId, code: 'ANNUAL' } });
  const leaveFrom = addDays(today, -20);
  const leaveTo = addDays(today, -18);
  at(kit, addDays(today, -24), '09:00');
  const kevinLeave = await kit.leave.applyLeave(kevin, applyLeaveSchema.parse({ leaveTypeId: annual.id, startDate: leaveFrom, endDate: leaveTo, reason: 'Travelling upcountry for a family wedding' }));
  at(kit, addDays(today, -23), '10:00');
  await kit.leave.approveLeave(owner, kevinLeave.id, 'Enjoy the wedding');

  const sickStart = addDays(today, -2);
  let disputed: string | null = null;

  // Walk the calendar: declarations at 19:30, decisions at 20:45 the same day.
  for (let n = HISTORY_DAYS; n >= 0; n--) {
    const day = addDays(today, -n);
    const isSunday = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
    at(kit, day, '07:00');
    await kit.ledger.ensureObligations(owner.organizationId);
    if (isSunday) continue;
    const isToday = n === 0;

    // Brian: reliable, pays in full every day.
    await declareAndMaybeApprove(kit, owner, brian, day, rate(0), isToday ? 'pending' : 'approve');

    // Kevin: on leave for three days; pays a two-day advance on day -10.
    if (day < leaveFrom || day > leaveTo) {
      const amount = n === 10 ? '1200.00' : rate(1);
      if (n !== 9) await declareAndMaybeApprove(kit, owner, kevin, day, amount, 'approve');
    }

    // Dennis: one rejected declaration (day -12), otherwise full payments.
    if (n === 12) await declareAndMaybeApprove(kit, owner, dennis, day, rate(2), 'reject', 'No matching M-Pesa transaction found for this code');
    else await declareAndMaybeApprove(kit, owner, dennis, day, rate(2), isToday ? 'pending' : 'approve');

    // Samuel: partial payments on Fridays; rejection on day -6 which he disputes.
    if (n === 6) {
      disputed = await declareAndMaybeApprove(kit, owner, samuel, day, rate(3), 'reject', 'Amount on the statement does not match');
      at(kit, day, '21:30');
      await kit.payments.dispute(samuel, disputed, 'I sent the full amount, the confirmation SMS shows KES 500');
    } else {
      const friday = new Date(`${day}T00:00:00Z`).getUTCDay() === 5;
      await declareAndMaybeApprove(kit, owner, samuel, day, friday ? '300.00' : rate(3), isToday ? 'pending' : 'approve');
    }

    // Peter: falls behind (skips every third day), then reports sick two days ago.
    if (day < sickStart && n % 3 !== 0) await declareAndMaybeApprove(kit, owner, peter, day, rate(4), 'approve');

    // Collins: pays cash to the owner most days (owner-recorded), M-Pesa otherwise.
    if (!isToday) {
      if (n % 2 === 0) {
        at(kit, day, '20:00');
        await kit.payments.record(owner, recordPaymentSchema.parse({ riderId: collins.riderId, amount: rate(5), method: 'CASH', paidOn: day, note: 'Cash at the stage' }));
      } else {
        await declareAndMaybeApprove(kit, owner, collins, day, rate(5), 'approve');
      }
    }

    // Attendance for the last week.
    if (n <= 7 && !isToday) {
      at(kit, day, '21:30');
      const entries = riders
        .filter((r) => !(r.riderId === kevin.riderId && day >= leaveFrom && day <= leaveTo))
        .map((r) => ({ riderId: r.riderId, status: r.riderId === peter.riderId && day >= sickStart ? 'ABSENT' : 'PRESENT' }));
      await kit.attendance.upsert(owner, attendanceUpsertSchema.parse({ date: day, entries }));
    }
  }

  // Peter's sick-off: reported two days ago, owner asked for a clinic note.
  at(kit, sickStart, '08:15');
  const sick = await kit.leave.reportSickOff(peter, reportSickOffSchema.parse({ startDate: sickStart, expectedReturnDate: addDays(today, 3), description: 'Fever and joint pains, treated at Rongai Health Centre' }));
  at(kit, sickStart, '12:00');
  await kit.leave.requestClarification(owner, sick.id, 'Please upload the clinic note or treatment card');

  // Brian's pending leave request for next week.
  at(kit, today, '09:30');
  const emergency = await kit.prisma.leaveType.findFirstOrThrow({ where: { organizationId: owner.organizationId, code: 'EMERGENCY' } });
  await kit.leave.applyLeave(brian, applyLeaveSchema.parse({ leaveTypeId: emergency.id, startDate: addDays(today, 5), endDate: addDays(today, 6), reason: 'Taking my child to hospital for a review' }));

  // Fleet operations: a service schedule, completed services, expenses, an incident.
  at(kit, addDays(today, -15), '11:00');
  const svc = await kit.ops.createSchedule(owner, maintenanceScheduleSchema.parse({ motorbikeId: bikeIds[0]!, title: 'Engine oil service', intervalKm: 2000, intervalDays: 30, lastServiceOn: addDays(today, -40), lastServiceKm: 16_200 }));
  await kit.ops.createRecord(
    owner,
    maintenanceRecordSchema.parse({
      motorbikeId: bikeIds[0]!,
      scheduleId: svc.id,
      type: 'SERVICE',
      title: 'Oil change and chain adjustment',
      serviceDate: addDays(today, -15),
      odometerKm: 18_250,
      mechanicName: 'Juma Garage',
      garage: 'Kawangware Stage',
      labourCost: '300.00',
      parts: [
        { name: 'Engine oil 1L', quantity: 1, unitCost: '650.00' },
        { name: 'Oil filter', quantity: 1, unitCost: '250.00' },
      ],
    }),
  );
  at(kit, addDays(today, -8), '14:00');
  await kit.ops.createRecord(
    owner,
    maintenanceRecordSchema.parse({ motorbikeId: bikeIds[4]!, type: 'TYRES', title: 'Rear tyre replacement', serviceDate: addDays(today, -8), labourCost: '200.00', parts: [{ name: 'Rear tyre 3.00-18', quantity: 1, unitCost: '2800.00' }] }),
  );
  await kit.ops.createSchedule(owner, maintenanceScheduleSchema.parse({ motorbikeId: bikeIds[6]!, title: 'Brake inspection', intervalDays: 60, lastServiceOn: addDays(today, -58) }));
  for (const [n, e] of [
    [20, { category: 'INSURANCE', description: 'Comprehensive cover renewal KMFG 707G', amount: '9500.00', motorbikeId: bikeIds[6] }],
    [12, { category: 'PARKING', description: 'Monthly stage fees (7 bikes)', amount: '2100.00' }],
    [4, { category: 'LICENSING', description: 'County operating permit renewal', amount: '1500.00', motorbikeId: bikeIds[2] }],
  ] as const) {
    at(kit, addDays(today, -n), '16:00');
    await kit.ops.createExpense(owner, expenseSchema.parse({ ...e, expenseDate: addDays(today, -n) }));
  }
  at(kit, addDays(today, -5), '18:40');
  await kit.ops.createIncident(
    owner,
    incidentSchema.parse({
      riderId: dennis.riderId,
      motorbikeId: bikeIds[2]!,
      type: 'ACCIDENT',
      severity: 'LOW',
      occurredAt: zonedDateTimeToInstant(addDays(today, -5), '17:50', TZ).toISOString(),
      location: 'Thika Road, near Roysambu',
      description: 'Minor collision with a matatu at a junction. Rider unhurt; left indicator broken.',
      actionTaken: 'Indicator replaced, rider reminded about lane discipline',
      costAmount: '800.00',
    }),
  );
  at(kit, addDays(today, -1), '08:00');
  await kit.orgs.announce(owner, { title: 'Stage meeting on Saturday', body: 'All riders: we meet at the Kawangware stage on Saturday at 8am to go through the new safety checklist. Bring your helmets and reflector jackets.' });

  kit.clock.set(null);
  console.log(`Kariuki Boda Ventures: ${KARIUKI_BIKES.length} motorbikes, ${riderIds.length} riders, ${HISTORY_DAYS} days of history${disputed ? ', 1 disputed payment' : ''}`);
}

// ── Mombasa Riders Co. (second tenant, for isolation demos) ──

async function seedMombasa(kit: Kit, passwordHash: string): Promise<void> {
  if (await kit.prisma.user.findUnique({ where: { phone: '+254700000002' } })) {
    console.log('Mombasa Riders Co. already seeded');
    return;
  }
  const today = orgToday(TZ);
  const start = addDays(today, -7);
  at(kit, start, '08:00');
  const owner = await createOrg(kit, 'Mombasa Riders Co.', 'Hassan Abdalla', '+254700000002', 'hassan@mombasariders.co.ke', 'STARTER', passwordHash);
  const people = [
    { fullName: 'Omar Said', phone: '+254733000001', nationalId: '27654398', reg: 'KMEZ 811K', make: 'Bajaj', model: 'Boxer BM150' },
    { fullName: 'Juma Mwinyi', phone: '+254733000002', nationalId: '30198765', reg: 'KMEY 922L', make: 'TVS', model: 'HLX 125' },
  ];
  const riderCtxs: RiderContext[] = [];
  for (const p of people) {
    const bike = await kit.bikes.create(owner, createMotorbikeSchema.parse({ registrationNumber: p.reg, make: p.make, model: p.model, year: 2023 }));
    const { rider } = await kit.riders.create(
      owner,
      createRiderSchema.parse({ fullName: p.fullName, phone: p.phone, nationalId: p.nationalId, emergencyContactName: 'Fatuma Ali', emergencyContactPhone: '+254744000001', employedOn: start, createLogin: true }),
    );
    await setRiderPassword(kit, rider.id, passwordHash);
    await kit.assignments.create(owner, createAssignmentSchema.parse({ riderId: rider.id, motorbikeId: bike.id, startsAt: kit.clock.now().toISOString() }));
    await kit.remittance.createSchedule(owner, rider.id, createScheduleSchema.parse({ frequency: 'DAILY', amount: '450.00', restDays: [5], effectiveFrom: start }));
    riderCtxs.push(await riderCtx(kit, owner, rider.id));
  }
  for (let n = 7; n >= 1; n--) {
    const day = addDays(today, -n);
    if (new Date(`${day}T00:00:00Z`).getUTCDay() === 5) continue;
    for (const r of riderCtxs) await declareAndMaybeApprove(kit, owner, r, day, '450.00', 'approve');
  }
  kit.clock.set(null);
  console.log('Mombasa Riders Co.: 2 motorbikes, 2 riders, 7 days of history');
}

main().catch((err: unknown) => {
  console.error(err);
  process.exit(1);
});

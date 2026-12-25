import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { addDays } from '@endeshapay/shared';
import { env } from '../../config/env';
import { toDbDate } from '../../common/format';
import { PlatformSettingsCache } from '../../common/platform-settings.cache';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { LedgerService } from '../../services/ledger.service';
import { NotificationService } from '../../services/notification.service';
import { PAST_DUE_GRACE_DAYS } from '../../services/plan-limits.service';
import { DashboardService } from '../dashboard/dashboard.service';
import { LeaveService } from '../leave/leave.service';
import { MessagingService } from '../messaging/messaging.service';
import { sms } from '../messaging/templates';
import { TrackingService } from '../tracking/tracking.service';

const TZ = 'Africa/Nairobi';

/**
 * Scheduled jobs. Every job is idempotent and also has a lazy equivalent on the request path
 * (ensureObligations runs before reads), so a missed run never corrupts the ledger.
 * Disabled with JOBS_ENABLED=false (tests, extra API replicas).
 */
@Injectable()
export class JobsService {
  private readonly logger = new Logger('Jobs');

  constructor(
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly ledger: LedgerService,
    private readonly leave: LeaveService,
    private readonly dashboard: DashboardService,
    private readonly notifications: NotificationService,
    private readonly settings: PlatformSettingsCache,
    private readonly tracking: TrackingService,
    private readonly messaging: MessagingService,
  ) {}

  private get enabled(): boolean {
    return env().JOBS_ENABLED;
  }

  private liveOrgs() {
    return this.prisma.organization.findMany({ where: { status: { in: ['TRIAL', 'ACTIVE'] } }, select: { id: true, timezone: true } });
  }

  @Cron('5 0 * * *', { timeZone: TZ })
  async generateObligations(): Promise<number> {
    if (!this.enabled) return 0;
    let created = 0;
    for (const org of await this.liveOrgs()) {
      try {
        created += await this.ledger.ensureObligations(org.id);
      } catch (e) {
        this.logger.error(`Obligation generation failed for ${org.id}: ${(e as Error).message}`);
      }
    }
    this.logger.log(`Obligations generated: ${created}`);
    return created;
  }

  /** Moves riders onto/off leave and sick-off as approved date ranges start and end. */
  @Cron('10 0 * * *', { timeZone: TZ })
  async syncLeaveStatuses(): Promise<number> {
    if (!this.enabled) return 0;
    let checked = 0;
    for (const org of await this.liveOrgs()) {
      const yesterday = toDbDate(addDays(this.ledger.today(org.timezone), -1));
      const riders = await this.prisma.rider.findMany({
        where: {
          organizationId: org.id,
          archivedAt: null,
          OR: [
            { status: { in: ['ON_LEAVE', 'SICK_OFF'] } },
            { leaveRequests: { some: { status: 'APPROVED', endDate: { gte: yesterday } } } },
            { sickOffs: { some: { status: 'APPROVED' } } },
          ],
        },
        select: { id: true },
      });
      const ctx = this.ledger.systemContext(org.id, org.timezone);
      for (const r of riders) {
        try {
          await this.leave.syncRiderStatus(this.prisma, ctx, org.id, r.id, org.timezone);
          checked++;
        } catch (e) {
          this.logger.error(`Status sync failed for rider ${r.id}: ${(e as Error).message}`);
        }
      }
    }
    return checked;
  }

  /** Lapsed paid periods go PAST_DUE for a grace week, then EXPIRED; lapsed trials expire. */
  @Cron('0 1 * * *', { timeZone: TZ })
  async expireSubscriptions(): Promise<number> {
    if (!this.enabled) return 0;
    // EndeshaPay is free while billing is off: trials and subscriptions are left as they are.
    if (!(await this.settings.get()).billingEnforced) return 0;
    const now = this.clock.now();
    const graceCutoff = new Date(now.getTime() - PAST_DUE_GRACE_DAYS * 86_400_000);
    const [pastDue, expired, trials] = await this.prisma.$transaction([
      this.prisma.subscription.updateMany({ where: { status: 'ACTIVE', currentPeriodEnd: { lt: now, gte: graceCutoff } }, data: { status: 'PAST_DUE' } }),
      this.prisma.subscription.updateMany({ where: { status: { in: ['ACTIVE', 'PAST_DUE'] }, currentPeriodEnd: { lt: graceCutoff } }, data: { status: 'EXPIRED' } }),
      this.prisma.subscription.updateMany({ where: { status: 'TRIALING', currentPeriodEnd: { lt: now } }, data: { status: 'EXPIRED' } }),
    ]);
    return pastDue.count + expired.count + trials.count;
  }

  /**
   * Billing reminders, 9am: the trial or paid period ends in 3 days or tomorrow, or ended yesterday.
   * Owners and managers get an alert; the owner also gets a text 3 days before and the day after.
   */
  @Cron('0 9 * * *', { timeZone: TZ })
  async billingReminders(): Promise<number> {
    if (!this.enabled) return 0;
    return this.sendBillingReminders();
  }

  async sendBillingReminders(): Promise<number> {
    if (!(await this.settings.get()).billingEnforced) return 0;
    const now = this.clock.now();
    const DAY = 86_400_000;
    // Each window is one day wide, so a daily run reminds each owner once per step.
    const steps = [
      { from: 2 * DAY, to: 3 * DAY, when: 'in 3 days', text: true },
      { from: 0, to: DAY, when: 'tomorrow', text: false },
      { from: -DAY, to: 0, when: 'ended', text: true },
    ];
    const owner = env().OWNER_APP_URL;
    let sent = 0;
    for (const step of steps) {
      const subs = await this.prisma.subscription.findMany({
        where: {
          // EXPIRED too: the 1am job may already have ended a trial that ran out yesterday.
          status: { in: ['TRIALING', 'ACTIVE', 'PAST_DUE', 'EXPIRED'] },
          currentPeriodEnd: { gt: new Date(now.getTime() + step.from), lte: new Date(now.getTime() + step.to) },
          organization: { status: { in: ['TRIAL', 'ACTIVE'] } },
        },
        select: { organizationId: true, status: true, currentPeriodEnd: true, trialEndsAt: true, organization: { select: { timezone: true } } },
      });
      for (const s of subs) {
        const trial = s.status === 'TRIALING' || (s.status === 'EXPIRED' && !!s.trialEndsAt && s.trialEndsAt.getTime() === s.currentPeriodEnd.getTime());
        const date = new Intl.DateTimeFormat('en-KE', { day: 'numeric', month: 'short', timeZone: s.organization.timezone }).format(s.currentPeriodEnd);
        const what = trial ? 'Your free trial' : 'Your EndeshaPay payment';
        const title =
          step.when === 'ended'
            ? trial
              ? 'Your free trial has ended'
              : 'Your EndeshaPay payment is due'
            : `${what} ${trial ? 'ends' : 'is due'} ${step.when}`;
        const body =
          step.when === 'ended'
            ? `Pay for your bikes to keep adding riders and bikes. Everything you have keeps working${trial ? '' : ` for ${PAST_DUE_GRACE_DAYS} more days`}.`
            : `${trial ? 'It ends' : 'It is due'} on ${date}. Pay for your bikes in Billing to keep going.`;
        const userIds = await this.notifications.managersOf(s.organizationId);
        await this.notifications.notify({ organizationId: s.organizationId, userIds, type: 'BILLING_REMINDER', title, body, entityType: 'Billing', entityId: s.organizationId });
        if (step.text && this.messaging.smsEnabled) {
          const owners = await this.prisma.membership.findMany({
            where: { organizationId: s.organizationId, role: 'OWNER', status: 'ACTIVE' },
            select: { user: { select: { id: true, phone: true } } },
          });
          for (const m of owners) {
            if (!m.user.phone) continue;
            await this.messaging.sendSms(m.user.phone, `EndeshaPay: ${title}. ${body} Pay here: ${owner}/billing`, {
              purpose: 'BILLING_REMINDER',
              userId: m.user.id,
              organizationId: s.organizationId,
            });
          }
        }
        sent++;
      }
    }
    return sent;
  }

  /** Reminds owners/managers about documents expiring in exactly N days (N = org setting, 7, 1, 0). */
  /** Location tracking: not-moving alerts, every 15 minutes. */
  @Cron('*/15 * * * *', { timeZone: TZ })
  async trackingIdleAlerts(): Promise<number> {
    if (!this.enabled) return 0;
    return this.tracking.idleAlerts();
  }

  /** Location points are kept for 90 days. */
  @Cron('30 2 * * *', { timeZone: TZ })
  async purgeOldLocations(): Promise<number> {
    if (!this.enabled) return 0;
    return this.tracking.purgeOld();
  }

  /**
   * One phone reminder per payment, sent in the hour before it is due, to riders who still have
   * something left to send (after counting payments already waiting for the boss).
   */
  @Cron('*/15 * * * *', { timeZone: TZ })
  async dueReminders(): Promise<number> {
    if (!this.enabled) return 0;
    return this.sendDueReminders();
  }

  async sendDueReminders(): Promise<number> {
    const now = this.clock.now();
    const soon = new Date(now.getTime() + 60 * 60_000);
    const orgs = new Map(
      (
        await this.prisma.organization.findMany({
          where: { status: { in: ['TRIAL', 'ACTIVE'] } },
          select: { id: true, timezone: true, currency: true, settings: { select: { smsReminders: true } } },
        })
      ).map((o) => [o.id, o]),
    );
    if (!orgs.size) return 0;
    const texts = this.messaging.smsEnabled;
    const due = await this.prisma.paymentObligation.findMany({
      where: {
        status: { in: ['OPEN', 'PARTIALLY_SETTLED'] },
        dueAt: { gt: now, lte: soon },
        organizationId: { in: [...orgs.keys()] },
        rider: { status: 'ACTIVE', userId: { not: null } },
      },
      select: {
        id: true,
        organizationId: true,
        riderId: true,
        dueAt: true,
        amountDue: true,
        amountAdjusted: true,
        amountSettled: true,
        rider: { select: { userId: true, phone: true } },
      },
    });
    let sent = 0;
    for (const o of due) {
      const left = Number(o.amountDue) + Number(o.amountAdjusted) - Number(o.amountSettled);
      const org = orgs.get(o.organizationId);
      if (left <= 0 || !org) continue;
      const already = await this.prisma.notification.count({ where: { type: 'PAYMENT_DUE_SOON', entityType: 'PaymentObligation', entityId: o.id } });
      if (already) continue;
      const waiting = await this.prisma.payment.aggregate({
        where: { organizationId: o.organizationId, riderId: o.riderId, status: 'PENDING' },
        _sum: { amount: true },
      });
      const stillToSend = left - Number(waiting._sum.amount ?? 0);
      if (stillToSend <= 0) continue;
      const time = new Intl.DateTimeFormat('en-KE', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: org.timezone }).format(o.dueAt);
      const amount = `${org.currency} ${stillToSend.toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;
      await this.notifications.notify({
        organizationId: o.organizationId,
        userIds: [o.rider.userId!],
        type: 'PAYMENT_DUE_SOON',
        title: `Reminder: ${amount} is due by ${time}`,
        body: 'Send it to your boss, then tap “I\'ve paid” in the app.',
        entityType: 'PaymentObligation',
        entityId: o.id,
      });
      // Riders without phone alerts would never see the reminder: text it, when the owner wants that.
      if (texts && org.settings?.smsReminders && !(await this.prisma.pushSubscription.count({ where: { userId: o.rider.userId!, app: 'rider' } }))) {
        await this.messaging.sendSms(o.rider.phone, sms.paymentReminder({ amount, dueTime: time }), {
          purpose: 'PAYMENT_REMINDER',
          userId: o.rider.userId,
          organizationId: o.organizationId,
        });
      }
      sent++;
    }
    return sent;
  }

  /** At 8pm in each organisation's own time zone, owners and managers get the day in one line. */
  @Cron('0 * * * *', { timeZone: TZ })
  async dailySummaries(): Promise<number> {
    if (!this.enabled) return 0;
    return this.sendDailySummaries();
  }

  async sendDailySummaries(atHour = 20): Promise<number> {
    let sent = 0;
    const now = this.clock.now();
    const orgs = await this.prisma.organization.findMany({ where: { status: { in: ['TRIAL', 'ACTIVE'] } }, select: { id: true, timezone: true, currency: true } });
    for (const org of orgs) {
      const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: org.timezone }).format(now));
      if (hour !== atHour) continue;
      try {
        const day = await this.dashboard.daySummary(org.id, org.timezone);
        if (day.expected <= 0) continue;
        const entityId = `${org.id}:${day.date}`;
        if (await this.prisma.notification.count({ where: { type: 'DAILY_SUMMARY', entityType: 'DailySummary', entityId } })) continue;
        const kes = (c: number) => `${org.currency} ${(c / 100).toLocaleString('en-KE', { maximumFractionDigits: 2 })}`;
        const parts = [
          day.notPaid ? `${day.notPaid} rider${day.notPaid === 1 ? '' : 's'} still to pay` : 'Everyone has paid',
          ...(day.toConfirm ? [`${day.toConfirm} payment${day.toConfirm === 1 ? '' : 's'} to confirm`] : []),
        ];
        await this.notifications.notify({
          organizationId: org.id,
          userIds: await this.notifications.managersOf(org.id),
          type: 'DAILY_SUMMARY',
          title: `Today: ${kes(day.collected)} of ${kes(day.expected)} collected`,
          body: parts.join(' · ') + '.',
          entityType: 'DailySummary',
          entityId,
        });
        sent++;
      } catch (e) {
        this.logger.error(`Daily summary failed for ${org.id}: ${(e as Error).message}`);
      }
    }
    return sent;
  }

  @Cron('0 7 * * *', { timeZone: TZ })
  async expiryReminders(): Promise<number> {
    if (!this.enabled) return 0;
    if (!(await this.settings.get()).notifications.expiryReminders) return 0;
    let sent = 0;
    for (const org of await this.liveOrgs()) {
      const settings = await this.prisma.organizationSettings.findUnique({ where: { organizationId: org.id } });
      const marks = new Set([settings?.expiryReminderDays ?? 30, 7, 1, 0]);
      const alerts = (await this.dashboard.expiring(org.id, this.ledger.today(org.timezone))).filter((a) => marks.has(a.daysLeft));
      if (!alerts.length) continue;
      const managers = await this.notifications.managersOf(org.id);
      for (const a of alerts) {
        await this.notifications.notify({
          organizationId: org.id,
          userIds: managers,
          type: 'DOCUMENT_EXPIRING',
          title: a.daysLeft === 0 ? `${a.label} expires today` : `${a.label} expires in ${a.daysLeft} day${a.daysLeft === 1 ? '' : 's'}`,
          body: `Renew before ${a.expiresOn} to stay compliant.`,
          entityType: a.entityType,
          entityId: a.entityId,
        });
        sent++;
      }
    }
    return sent;
  }
}

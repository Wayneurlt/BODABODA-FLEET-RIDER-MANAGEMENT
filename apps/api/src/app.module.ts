import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerModule } from '@nestjs/throttler';
import { env } from './config/env';
import { GlobalExceptionFilter } from './common/exception.filter';
import { JwtAuthGuard, ScopeGuard } from './common/guards';
import { PlatformSettingsCache } from './common/platform-settings.cache';
import { CoreModule } from './common/prisma.service';
import { RequestIdMiddleware } from './common/request-id.middleware';
import { AdminController } from './modules/admin/admin.controller';
import { MessagingController } from './modules/messaging/messaging.controller';
import { BillingController, PaystackWebhookController } from './modules/billing/billing.controller';
import { BillingService } from './modules/billing/billing.service';
import { AdminService } from './modules/admin/admin.service';
import { AssignmentsService } from './modules/assignments/assignments.service';
import { AttendanceService } from './modules/attendance/attendance.service';
import { AuthController } from './modules/auth/auth.controller';
import { AuthService } from './modules/auth/auth.service';
import { DashboardService } from './modules/dashboard/dashboard.service';
import { FleetOpsController } from './modules/fleet-ops/fleet-ops.controller';
import { FleetOpsService } from './modules/fleet-ops/fleet-ops.service';
import { HealthController, PublicController } from './modules/health/health.controller';
import { JobsService } from './modules/jobs/jobs.service';
import { LeaveController } from './modules/leave/leave.controller';
import { LeaveService } from './modules/leave/leave.service';
import { MeController } from './modules/me/me.controller';
import { MembersController } from './modules/members/members.controller';
import { MembersService } from './modules/members/members.service';
import { MeService } from './modules/me/me.service';
import { AssignmentsController, MotorbikesController } from './modules/motorbikes/motorbikes.controller';
import { MotorbikesService } from './modules/motorbikes/motorbikes.service';
import { OrganizationController, SignedFilesController } from './modules/organization/organization.controller';
import { OrganizationService } from './modules/organization/organization.service';
import { PaymentsController } from './modules/payments/payments.controller';
import { PaymentsService } from './modules/payments/payments.service';
import { RemittanceService } from './modules/remittance/remittance.service';
import { ReportsController } from './modules/reports/reports.controller';
import { ReportsService } from './modules/reports/reports.service';
import { RidersController } from './modules/riders/riders.controller';
import { RidersService } from './modules/riders/riders.service';
import { AuditService } from './services/audit.service';
import { CounterService } from './services/counter.service';
import { FilesService } from './services/files.service';
import { LedgerService } from './services/ledger.service';
import { LookupService } from './services/lookup.service';
import { NotificationService } from './services/notification.service';
import { OrgFactoryService } from './services/org-factory.service';
import { PlanLimitsService } from './services/plan-limits.service';
import { MyTrackingController, TrackingController } from './modules/tracking/tracking.controller';
import { TrackingService } from './modules/tracking/tracking.service';
import { PushController } from './modules/push/push.controller';
import { PushService } from './modules/push/push.service';
import { MessagingService } from './modules/messaging/messaging.service';

/** Domain services shared by controllers, jobs and the seed script. */
export const DOMAIN_PROVIDERS = [
  PlatformSettingsCache,
  AuditService,
  CounterService,
  FilesService,
  LedgerService,
  LookupService,
  NotificationService,
  PushService,
  MessagingService,
  OrgFactoryService,
  PlanLimitsService,
  AuthService,
  OrganizationService,
  MembersService,
  RidersService,
  MotorbikesService,
  AssignmentsService,
  RemittanceService,
  PaymentsService,
  AttendanceService,
  LeaveService,
  FleetOpsService,
  DashboardService,
  ReportsService,
  MeService,
  AdminService,
  BillingService,
  TrackingService,
  JobsService,
];

@Module({
  imports: [
    CoreModule,
    JwtModule.registerAsync({
      global: true,
      useFactory: () => ({ secret: env().JWT_ACCESS_SECRET, signOptions: { expiresIn: env().JWT_ACCESS_TTL_SECONDS } }),
    }),
    // Only the auth controller opts in (ThrottlerGuard there). THROTTLE_DISABLED is honoured in tests only.
    ThrottlerModule.forRoot({
      throttlers: [{ name: 'default', ttl: 60_000, limit: 60 }],
      skipIf: () => env().NODE_ENV === 'test' && process.env.THROTTLE_DISABLED === 'true',
    }),
    ScheduleModule.forRoot(),
  ],
  controllers: [
    HealthController,
    PublicController,
    AuthController,
    OrganizationController,
    MembersController,
    SignedFilesController,
    RidersController,
    MotorbikesController,
    AssignmentsController,
    PaymentsController,
    LeaveController,
    FleetOpsController,
    ReportsController,
    MeController,
    TrackingController,
    MyTrackingController,
    PushController,
    AdminController,
    MessagingController,
    BillingController,
    PaystackWebhookController,
  ],
  providers: [
    ...DOMAIN_PROVIDERS,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: ScopeGuard },
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestIdMiddleware).forRoutes('*');
  }
}

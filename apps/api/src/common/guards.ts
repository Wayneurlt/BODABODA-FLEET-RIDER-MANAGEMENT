import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { hasPermission, type Permission, type PlatformRoleName } from '@bodamanager/shared';
import { AppException, forbidden, unauthenticated } from './errors';
import { IS_PUBLIC, PERMISSION, requestMeta, type AppRequest } from './context';
import { ClockService, PrismaService } from './prisma.service';
import { PlatformSettingsCache } from './platform-settings.cache';

export interface AccessTokenClaims {
  sub: string;
  pr: PlatformRoleName | null;
  sid: string;
}

const PREFIX = '/api/v1';

const ORG_SELECT = { id: true, status: true, timezone: true, currency: true } as const;
const membershipQuery = (prisma: PrismaService, userId: string, organizationId: string) =>
  prisma.membership.findUnique({
    where: { userId_organizationId: { userId, organizationId } },
    include: { organization: { select: ORG_SELECT } },
  });
const riderQuery = (prisma: PrismaService, userId: string) =>
  prisma.rider.findUnique({ where: { userId }, include: { organization: { select: ORG_SELECT } } });

/**
 * Scope lookups started by JwtAuthGuard while it checks the session, so the two database round
 * trips overlap instead of running back to back (each costs ~180ms against a hosted database).
 * ScopeGuard only uses a prefetched result for the same user id the session check confirmed.
 */
interface ScopePrefetch {
  userId: string;
  membership?: ReturnType<typeof membershipQuery>;
  rider?: ReturnType<typeof riderQuery>;
}
const prefetched = new WeakMap<AppRequest, ScopePrefetch>();

function prefetchScope(prisma: PrismaService, req: AppRequest, userId: string): void {
  const path = req.path;
  const entry: ScopePrefetch = { userId };
  if (path.startsWith(`${PREFIX}/org`)) {
    const orgId = req.headers['x-organization-id'];
    if (typeof orgId !== 'string' || !orgId) return;
    entry.membership = membershipQuery(prisma, userId, orgId);
    entry.membership.catch(() => undefined); // awaited (and surfaced) by ScopeGuard
  } else if (path.startsWith(`${PREFIX}/me`)) {
    entry.rider = riderQuery(prisma, userId);
    entry.rider.catch(() => undefined);
  } else {
    return;
  }
  prefetched.set(req, entry);
}

/**
 * Global guard #1 — authentication. Verifies the access token, the session behind it and the
 * user's status; enforces forced password change and maintenance mode.
 */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly clock: ClockService,
    private readonly settings: PlatformSettingsCache,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, [context.getHandler(), context.getClass()]);
    if (isPublic) return true;
    const req = context.switchToHttp().getRequest<AppRequest>();

    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw unauthenticated();
    let claims: AccessTokenClaims;
    try {
      claims = await this.jwt.verifyAsync<AccessTokenClaims>(header.slice(7));
    } catch {
      throw unauthenticated('UNAUTHENTICATED', 'Your session has expired. Please sign in again.');
    }

    prefetchScope(this.prisma, req, claims.sub);
    const session = await this.prisma.session.findUnique({
      where: { id: claims.sid },
      include: { user: { select: { id: true, status: true, platformRole: true, fullName: true, mustChangePassword: true } } },
    });
    const now = this.clock.now();
    if (!session || session.userId !== claims.sub || session.revokedAt || session.expiresAt <= now) {
      throw unauthenticated('SESSION_REVOKED', 'Your session has ended. Please sign in again.');
    }
    if (session.user.status !== 'ACTIVE') {
      throw new AppException('ACCOUNT_DISABLED', 'This account has been disabled', HttpStatus.FORBIDDEN);
    }

    req.auth = {
      userId: session.user.id,
      sessionId: session.id,
      familyId: session.familyId,
      platformRole: session.user.platformRole,
      fullName: session.user.fullName,
      mustChangePassword: session.user.mustChangePassword,
    };

    const path = req.path;
    const isAuthRoute = path.startsWith(`${PREFIX}/auth`);
    if (session.user.mustChangePassword && !isAuthRoute) {
      throw new AppException('PASSWORD_CHANGE_REQUIRED', 'Please set a new password to continue', HttpStatus.FORBIDDEN);
    }

    if (!isAuthRoute && !path.startsWith(`${PREFIX}/admin`) && !session.user.platformRole) {
      const platform = await this.settings.get();
      if (platform.maintenanceMode) {
        throw new AppException(
          'MAINTENANCE_MODE',
          platform.maintenanceMessage ?? 'BodaManager is undergoing maintenance. Please try again shortly.',
          HttpStatus.SERVICE_UNAVAILABLE,
        );
      }
    }
    return true;
  }
}

/**
 * Global guard #2 — scope + permission. The URL prefix decides the scope, so a controller
 * cannot accidentally be mounted without tenant resolution:
 *   /org/*   → owner/manager membership of X-Organization-Id
 *   /me/*    → the caller's own rider record
 *   /admin/* → platform role
 */
@Injectable()
export class ScopeGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AppRequest>();
    const permission = this.reflector.getAllAndOverride<Permission | undefined>(PERMISSION, [context.getHandler(), context.getClass()]);
    if (!req.auth) return true; // public route
    const path = req.path;

    if (path.startsWith(`${PREFIX}/org`)) {
      const orgId = req.headers['x-organization-id'];
      if (typeof orgId !== 'string' || !orgId) {
        throw new AppException('ORG_REQUIRED', 'Choose an organisation first (X-Organization-Id header)', HttpStatus.BAD_REQUEST);
      }
      const pre = prefetched.get(req);
      const membership = await (pre?.userId === req.auth.userId && pre.membership ? pre.membership : membershipQuery(this.prisma, req.auth.userId, orgId));
      if (!membership || membership.status !== 'ACTIVE') throw forbidden('You are not a member of this organisation');
      const org = membership.organization;
      if (org.status === 'DEACTIVATED') {
        throw new AppException('ORG_SUSPENDED', 'This organisation has been deactivated', HttpStatus.FORBIDDEN);
      }
      if (org.status === 'SUSPENDED' && req.method !== 'GET') {
        throw new AppException('ORG_SUSPENDED', 'This organisation is suspended. It is read-only until reactivated.', HttpStatus.FORBIDDEN);
      }
      if (permission && !hasPermission(membership.role, permission)) throw forbidden();
      req.tenant = {
        kind: 'org',
        organizationId: org.id,
        userId: req.auth.userId,
        role: membership.role,
        timezone: org.timezone,
        currency: org.currency,
        meta: requestMeta(req),
      };
      return true;
    }

    if (path.startsWith(`${PREFIX}/me`)) {
      const pre = prefetched.get(req);
      const rider = await (pre?.userId === req.auth.userId && pre.rider ? pre.rider : riderQuery(this.prisma, req.auth.userId));
      if (!rider || rider.archivedAt) throw forbidden('Only riders can use this part of the app');
      if (['SUSPENDED', 'DEACTIVATED'].includes(rider.organization.status)) {
        throw new AppException('ORG_SUSPENDED', 'Your organisation account is not active. Please contact your boss.', HttpStatus.FORBIDDEN);
      }
      if (permission && !hasPermission('RIDER', permission)) throw forbidden();
      req.riderCtx = {
        kind: 'rider',
        organizationId: rider.organizationId,
        riderId: rider.id,
        userId: req.auth.userId,
        timezone: rider.organization.timezone,
        currency: rider.organization.currency,
        riderStatus: rider.status,
        meta: requestMeta(req),
      };
      return true;
    }

    if (path.startsWith(`${PREFIX}/admin`)) {
      const role = req.auth.platformRole;
      if (!role) throw forbidden('Platform staff only');
      if (permission && !hasPermission(role, permission)) throw forbidden();
      req.platform = { kind: 'platform', userId: req.auth.userId, role, meta: requestMeta(req) };
      return true;
    }

    return true;
  }
}

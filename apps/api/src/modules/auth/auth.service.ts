import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import type { AuthEventType, User } from '@endeshapay/database';
import { normalisePhone, type AuthResponse, type MeResponse, type SessionUser } from '@endeshapay/shared';
import type { z } from 'zod';
import type { changePasswordSchema, loginSchema, registerOwnerSchema, resetPasswordSchema } from '@endeshapay/validation';
import { env } from '../../config/env';
import { AppException, unauthenticated } from '../../common/errors';
import type { AuthUser, RequestMeta } from '../../common/context';
import { ClockService, PrismaService } from '../../common/prisma.service';
import { hashPassword, OrgFactoryService, verifyPassword } from '../../services/org-factory.service';
import type { AccessTokenClaims } from '../../common/guards';

const sha256 = (v: string) => createHash('sha256').update(v).digest('hex');
// A real Argon2id hash of a random string; verifying against it equalises timing for unknown users.
let dummyHash: Promise<string> | null = null;

export interface IssuedTokens {
  response: AuthResponse;
  refreshToken: string;
  refreshExpiresAt: Date;
}

/** How long a just-rotated refresh token may be presented again before it counts as reuse. */
export const REFRESH_REUSE_GRACE_MS = 20_000;

@Injectable()
export class AuthService {
  private readonly logger = new Logger('Auth');

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly clock: ClockService,
    private readonly orgs: OrgFactoryService,
  ) {}

  private async findByIdentifier(identifier: string): Promise<User | null> {
    const id = identifier.trim();
    if (id.includes('@')) return this.prisma.user.findUnique({ where: { email: id.toLowerCase() } });
    const phone = normalisePhone(id);
    return phone ? this.prisma.user.findUnique({ where: { phone } }) : null;
  }

  async event(type: AuthEventType, meta: RequestMeta, userId: string | null, identifier?: string | null): Promise<void> {
    await this.prisma.authEvent.create({
      data: { type, userId, identifier: identifier ?? null, ip: meta.ip, userAgent: meta.userAgent, createdAt: this.clock.now() },
    });
  }

  async login(input: z.output<typeof loginSchema>, meta: RequestMeta): Promise<IssuedTokens> {
    const user = await this.findByIdentifier(input.identifier);
    if (!user) {
      dummyHash ??= hashPassword(randomBytes(16).toString('hex'));
      await verifyPassword(await dummyHash, input.password);
      await this.event('LOGIN_FAILED', meta, null, input.identifier);
      throw this.invalidCredentials();
    }
    const ok = await verifyPassword(user.passwordHash, input.password);
    if (!ok || !(await this.matchesApp(user, input.app))) {
      await this.event('LOGIN_FAILED', meta, user.id, input.identifier);
      throw this.invalidCredentials();
    }
    if (user.status !== 'ACTIVE') {
      await this.event('LOGIN_FAILED', meta, user.id, input.identifier);
      throw new AppException('ACCOUNT_DISABLED', 'This account has been disabled. Contact your administrator.', HttpStatus.FORBIDDEN);
    }
    await this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: this.clock.now() } });
    await this.event('LOGIN_SUCCESS', meta, user.id, input.identifier);
    return this.issue(user, randomUUID(), meta);
  }

  private invalidCredentials() {
    return new AppException('INVALID_CREDENTIALS', 'Wrong phone number/email or password', HttpStatus.UNAUTHORIZED);
  }

  /** Owner app → active membership; rider app → rider profile; admin console → platform role. */
  private async matchesApp(user: User, app: 'owner' | 'rider' | 'admin'): Promise<boolean> {
    if (app === 'admin') return !!user.platformRole;
    if (app === 'rider') return !!(await this.prisma.rider.findFirst({ where: { userId: user.id, archivedAt: null }, select: { id: true } }));
    return (await this.prisma.membership.count({ where: { userId: user.id, status: 'ACTIVE' } })) > 0;
  }

  async registerOwner(input: z.output<typeof registerOwnerSchema>, meta: RequestMeta): Promise<IssuedTokens> {
    const passwordHash = await hashPassword(input.password);
    const plan = await this.prisma.subscriptionPlan.findUnique({ where: { code: 'STARTER' } });
    const { owner } = await this.prisma.tx((tx) =>
      this.orgs.create(tx, {
        name: input.organizationName,
        owner: { fullName: input.fullName, phone: input.phone, email: input.email, passwordHash, mustChangePassword: false },
        plan: plan?.isActive ? plan : null,
      }),
    );
    await this.prisma.user.update({ where: { id: owner.id }, data: { lastLoginAt: this.clock.now() } });
    await this.event('LOGIN_SUCCESS', meta, owner.id, input.phone);
    return this.issue(owner, randomUUID(), meta);
  }

  private async issue(user: User, familyId: string, meta: RequestMeta): Promise<IssuedTokens> {
    const now = this.clock.now();
    const refreshToken = randomBytes(32).toString('base64url');
    const refreshExpiresAt = new Date(now.getTime() + env().REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    // The profile (same as GET /auth/me) is loaded alongside the session insert: one round trip
    // instead of the client's follow-up /auth/me call.
    const [session, me] = await Promise.all([
      this.prisma.session.create({
        data: {
        userId: user.id,
        refreshTokenHash: sha256(refreshToken),
        familyId,
        userAgent: meta.userAgent,
        ip: meta.ip,
        expiresAt: refreshExpiresAt,
        lastUsedAt: now,
        createdAt: now,
      },
      }),
      this.me(user.id),
    ]);
    const claims: AccessTokenClaims = { sub: user.id, pr: user.platformRole, sid: session.id };
    const accessToken = await this.jwt.signAsync(claims);
    return {
      refreshToken,
      refreshExpiresAt,
      response: { accessToken, expiresIn: env().JWT_ACCESS_TTL_SECONDS, user: sessionUser(user), mustChangePassword: user.mustChangePassword, me },
    };
  }

  /**
   * Rotate a refresh token. Presenting an already-rotated token revokes the whole session family,
   * except within REFRESH_REUSE_GRACE_MS of its rotation: then it is a lost response (the API
   * restarted mid-request, the phone dropped signal, two tabs refreshed together), not theft,
   * and the caller simply gets a fresh session in the same family.
   */
  async refresh(refreshToken: string | undefined, meta: RequestMeta): Promise<IssuedTokens> {
    if (!refreshToken) throw unauthenticated('SESSION_REVOKED', 'Please sign in again');
    const session = await this.prisma.session.findUnique({ where: { refreshTokenHash: sha256(refreshToken) }, include: { user: true } });
    const now = this.clock.now();
    if (!session) throw unauthenticated('SESSION_REVOKED', 'Please sign in again');
    if (
      session.rotatedAt &&
      !session.revokedAt &&
      now.getTime() - session.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS &&
      session.expiresAt > now &&
      session.user.status === 'ACTIVE'
    ) {
      this.logger.log(`Refresh token retried ${Math.round((now.getTime() - session.rotatedAt.getTime()) / 1000)}s after rotation for user ${session.userId}; issued a fresh session`);
      return this.issue(session.user, session.familyId, meta);
    }
    if (session.rotatedAt || session.revokedAt) {
      if (session.rotatedAt && !session.revokedAt) {
        await this.prisma.session.updateMany({ where: { familyId: session.familyId, revokedAt: null }, data: { revokedAt: now } });
        await this.event('REFRESH_REUSE_DETECTED', meta, session.userId);
        this.logger.warn(`Refresh token reuse detected for user ${session.userId}; family revoked`);
      }
      throw unauthenticated('SESSION_REVOKED', 'Your session has ended. Please sign in again.');
    }
    if (session.expiresAt <= now) throw unauthenticated('SESSION_REVOKED', 'Your session has expired. Please sign in again.');
    if (session.user.status !== 'ACTIVE') {
      throw new AppException('ACCOUNT_DISABLED', 'This account has been disabled', HttpStatus.FORBIDDEN);
    }
    // Conditional update: two concurrent refreshes with the same token cannot both rotate.
    // The successor session is created in parallel (saves a round trip) but is only handed out
    // if this rotation won; otherwise it is revoked immediately and never leaves the server.
    const [rotated, issued] = await Promise.all([
      this.prisma.session.updateMany({
        where: { id: session.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: now, lastUsedAt: now },
      }),
      this.issue(session.user, session.familyId, meta),
    ]);
    if (rotated.count !== 1) {
      await this.prisma.session.updateMany({ where: { refreshTokenHash: sha256(issued.refreshToken) }, data: { revokedAt: now } });
      throw unauthenticated('SESSION_REVOKED', 'Please sign in again');
    }
    return issued;
  }

  async logout(auth: AuthUser, meta: RequestMeta): Promise<void> {
    await this.prisma.session.updateMany({ where: { familyId: auth.familyId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
    await this.event('LOGOUT', meta, auth.userId);
  }

  async logoutAll(auth: AuthUser, meta: RequestMeta): Promise<void> {
    await this.prisma.session.updateMany({ where: { userId: auth.userId, revokedAt: null }, data: { revokedAt: this.clock.now() } });
    await this.event('LOGOUT_ALL', meta, auth.userId);
  }

  async changePassword(auth: AuthUser, input: z.output<typeof changePasswordSchema>, meta: RequestMeta): Promise<void> {
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: auth.userId } });
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppException('VALIDATION_FAILED', 'Your current password is not correct', HttpStatus.BAD_REQUEST, {
        fields: { currentPassword: 'Your current password is not correct' },
      });
    }
    await this.prisma.user.update({
      where: { id: user.id },
      data: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false, status: user.status === 'PENDING_ACTIVATION' ? 'ACTIVE' : user.status },
    });
    // Keep this device signed in; end every other session.
    await this.prisma.session.updateMany({
      where: { userId: user.id, revokedAt: null, familyId: { not: auth.familyId } },
      data: { revokedAt: this.clock.now() },
    });
    await this.event('PASSWORD_CHANGED', meta, user.id);
  }

  async forgotPassword(identifier: string, meta: RequestMeta): Promise<void> {
    const user = await this.findByIdentifier(identifier);
    await this.event('PASSWORD_RESET_REQUESTED', meta, user?.id ?? null, identifier);
    if (!user || user.status === 'DISABLED') return;
    const token = randomBytes(32).toString('base64url');
    await this.prisma.userToken.create({
      data: { userId: user.id, type: 'PASSWORD_RESET', tokenHash: sha256(token), expiresAt: new Date(this.clock.now().getTime() + 30 * 60_000) },
    });
    if (env().NODE_ENV !== 'production') {
      // Delivery (SMS / email) plugs into the notification channel abstraction later.
      this.logger.log(`Password reset token for ${identifier}: ${token}`);
    }
  }

  async resetPassword(input: z.output<typeof resetPasswordSchema>, meta: RequestMeta): Promise<void> {
    const now = this.clock.now();
    const row = await this.prisma.userToken.findUnique({ where: { tokenHash: sha256(input.token) } });
    if (!row || row.type !== 'PASSWORD_RESET' || row.usedAt || row.expiresAt <= now) {
      throw new AppException('VALIDATION_FAILED', 'This reset link is invalid or has expired', HttpStatus.BAD_REQUEST, {
        fields: { token: 'This reset link is invalid or has expired' },
      });
    }
    const used = await this.prisma.userToken.updateMany({ where: { id: row.id, usedAt: null }, data: { usedAt: now } });
    if (used.count !== 1) throw new AppException('VALIDATION_FAILED', 'This reset link has already been used', HttpStatus.BAD_REQUEST);
    await this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash: await hashPassword(input.newPassword), mustChangePassword: false } });
    await this.prisma.session.updateMany({ where: { userId: row.userId, revokedAt: null }, data: { revokedAt: now } });
    await this.event('PASSWORD_RESET_COMPLETED', meta, row.userId);
  }

  async me(userId: string): Promise<MeResponse> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: { where: { status: 'ACTIVE' }, include: { organization: true }, orderBy: { createdAt: 'asc' } },
        rider: { include: { organization: { select: { name: true, timezone: true } } } },
      },
    });
    return {
      user: sessionUser(user),
      memberships: user.memberships.map((m) => ({
        role: m.role,
        organization: {
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
          status: m.organization.status,
          timezone: m.organization.timezone,
          currency: m.organization.currency,
        },
      })),
      rider:
        user.rider && !user.rider.archivedAt
          ? {
              id: user.rider.id,
              organizationId: user.rider.organizationId,
              organizationName: user.rider.organization.name,
              timezone: user.rider.organization.timezone,
              status: user.rider.status,
            }
          : null,
      platformRole: user.platformRole,
    };
  }
}

export function sessionUser(u: User): SessionUser {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    platformRole: u.platformRole,
    mustChangePassword: u.mustChangePassword,
  };
}

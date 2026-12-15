import { createParamDecorator, ExecutionContext, SetMetadata } from '@nestjs/common';
import type { OrgRoleName, Permission, PlatformRoleName } from '@bodamanager/shared';
import type { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
  requestId: string | null;
}

export interface AuthUser {
  userId: string;
  sessionId: string;
  familyId: string;
  platformRole: PlatformRoleName | null;
  fullName: string;
  mustChangePassword: boolean;
}

/** Owner/manager acting inside one organisation. Every /org service method takes this. */
export interface TenantContext {
  kind: 'org';
  organizationId: string;
  userId: string;
  role: OrgRoleName;
  timezone: string;
  currency: string;
  meta: RequestMeta;
}

/** A rider acting on their own records under /me. */
export interface RiderContext {
  kind: 'rider';
  organizationId: string;
  riderId: string;
  userId: string;
  timezone: string;
  currency: string;
  riderStatus: string;
  meta: RequestMeta;
}

/** Platform staff under /admin. */
export interface PlatformContext {
  kind: 'platform';
  userId: string;
  role: PlatformRoleName;
  meta: RequestMeta;
}

/** System actor for scheduled jobs. */
export interface SystemContext {
  kind: 'system';
  organizationId: string;
  timezone: string;
  meta: RequestMeta;
}

export type ActorContext = TenantContext | RiderContext | PlatformContext | SystemContext;

export interface AppRequest extends Request {
  requestId?: string;
  auth?: AuthUser;
  tenant?: TenantContext;
  riderCtx?: RiderContext;
  platform?: PlatformContext;
}

export const IS_PUBLIC = 'bm:public';
export const PERMISSION = 'bm:permission';

/** Skip authentication for this route. */
export const Public = () => SetMetadata(IS_PUBLIC, true);
/** Require a permission from the shared matrix. */
export const RequirePermission = (permission: Permission) => SetMetadata(PERMISSION, permission);

export const Tenant = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().tenant!);
export const Rider = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().riderCtx!);
export const Platform = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().platform!);
export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext) => ctx.switchToHttp().getRequest<AppRequest>().auth!);
export const Meta = createParamDecorator((_: unknown, ctx: ExecutionContext) => requestMeta(ctx.switchToHttp().getRequest<AppRequest>()));

export function requestMeta(req: AppRequest): RequestMeta {
  const ua = req.headers['user-agent'];
  return { ip: req.ip ?? null, userAgent: typeof ua === 'string' ? ua.slice(0, 300) : null, requestId: req.requestId ?? null };
}

export const SYSTEM_META: RequestMeta = { ip: null, userAgent: 'system', requestId: null };

export function actorUserId(ctx: ActorContext): string | null {
  return ctx.kind === 'system' ? null : ctx.userId;
}

export function actorRole(ctx: ActorContext): string {
  switch (ctx.kind) {
    case 'org':
      return ctx.role;
    case 'rider':
      return 'RIDER';
    case 'platform':
      return ctx.role;
    case 'system':
      return 'SYSTEM';
  }
}

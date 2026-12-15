import { Controller, Get, HttpCode, Post, Req, Res, UseGuards } from '@nestjs/common';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Response } from 'express';
import type { z } from 'zod';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  refreshSchema,
  registerOwnerSchema,
  resetPasswordSchema,
} from '@bodamanager/validation';
import type { AuthResponse, MeResponse } from '@bodamanager/shared';
import { env } from '../../config/env';
import { Auth, Meta, Public, type AppRequest, type AuthUser, type RequestMeta } from '../../common/context';
import { ZBody } from '../../common/zod';
import { AuthService, type IssuedTokens } from './auth.service';

export const REFRESH_COOKIE = 'bm_rt';
const COOKIE_PATH = '/api/v1/auth';

@Controller('auth')
@UseGuards(ThrottlerGuard)
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private send(req: AppRequest, res: Response, issued: IssuedTokens): AuthResponse {
    if (req.headers['x-client'] === 'mobile') return { ...issued.response, refreshToken: issued.refreshToken };
    res.cookie(REFRESH_COOKIE, issued.refreshToken, {
      httpOnly: true,
      secure: env().COOKIE_SECURE,
      sameSite: 'lax',
      path: COOKIE_PATH,
      expires: issued.refreshExpiresAt,
    });
    return issued.response;
  }

  private clear(res: Response): void {
    res.clearCookie(REFRESH_COOKIE, { path: COOKIE_PATH, httpOnly: true, sameSite: 'lax', secure: env().COOKIE_SECURE });
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('register-owner')
  async register(
    @ZBody(registerOwnerSchema) body: z.output<typeof registerOwnerSchema>,
    @Meta() meta: RequestMeta,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.send(req, res, await this.auth.registerOwner(body, meta));
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @HttpCode(200)
  @Post('login')
  async login(
    @ZBody(loginSchema) body: z.output<typeof loginSchema>,
    @Meta() meta: RequestMeta,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    return this.send(req, res, await this.auth.login(body, meta));
  }

  @Public()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @HttpCode(200)
  @Post('refresh')
  async refresh(
    @ZBody(refreshSchema) body: z.output<typeof refreshSchema>,
    @Meta() meta: RequestMeta,
    @Req() req: AppRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const token = body.refreshToken ?? (req.cookies?.[REFRESH_COOKIE] as string | undefined);
    try {
      return this.send(req, res, await this.auth.refresh(token, meta));
    } catch (e) {
      this.clear(res);
      throw e;
    }
  }

  @HttpCode(204)
  @Post('logout')
  async logout(@Auth() auth: AuthUser, @Meta() meta: RequestMeta, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logout(auth, meta);
    this.clear(res);
  }

  @HttpCode(204)
  @Post('logout-all')
  async logoutAll(@Auth() auth: AuthUser, @Meta() meta: RequestMeta, @Res({ passthrough: true }) res: Response): Promise<void> {
    await this.auth.logoutAll(auth, meta);
    this.clear(res);
  }

  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('change-password')
  async changePassword(@Auth() auth: AuthUser, @ZBody(changePasswordSchema) body: z.output<typeof changePasswordSchema>, @Meta() meta: RequestMeta) {
    await this.auth.changePassword(auth, body, meta);
  }

  @Public()
  @HttpCode(202)
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @Post('forgot-password')
  async forgot(@ZBody(forgotPasswordSchema) body: z.output<typeof forgotPasswordSchema>, @Meta() meta: RequestMeta) {
    await this.auth.forgotPassword(body.identifier, meta);
    return { ok: true };
  }

  @Public()
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('reset-password')
  async reset(@ZBody(resetPasswordSchema) body: z.output<typeof resetPasswordSchema>, @Meta() meta: RequestMeta) {
    await this.auth.resetPassword(body, meta);
  }

  @Get('me')
  me(@Auth() auth: AuthUser): Promise<MeResponse> {
    return this.auth.me(auth.userId);
  }
}

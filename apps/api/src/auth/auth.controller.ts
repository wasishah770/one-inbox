import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import {
  ChangePasswordSchema,
  CheckLinkSchema,
  LoginSchema,
  SetPasswordSchema,
  type ChangePassword,
  type CheckLink,
  type Login,
  type SetPassword,
  type StaffView,
} from '@one-inbox/shared';
import type { CookieOptions, Request, Response } from 'express';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { CurrentStaff, Public, readSessionToken, SESSION_COOKIE } from './auth.guard.js';
import { AuthService, SESSION_LIFETIME_MS } from './auth.service.js';

@Controller('auth')
export class AuthController {
  private readonly cookie: CookieOptions;

  constructor(
    private readonly auth: AuthService,
    @Inject(APP_ENV) env: AppEnv,
  ) {
    this.cookie = {
      httpOnly: true,
      // Not sent with requests started by other websites, which prevents forged approvals.
      sameSite: 'lax',
      secure: env.secureCookies,
      path: '/',
    };
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  async login(
    @Body({ schema: LoginSchema }) login: Login,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StaffView> {
    return this.startSession(response, await this.auth.login(login));
  }

  // The token of a password link travels in the body, because URLs end up in logs.
  @Public()
  @Post('link')
  @HttpCode(200)
  checkLink(
    @Body({ schema: CheckLinkSchema }) { token }: CheckLink,
  ): Promise<Pick<StaffView, 'fullName' | 'email'>> {
    return this.auth.checkLink(token);
  }

  @Public()
  @Post('link/password')
  @HttpCode(200)
  async setPassword(
    @Body({ schema: SetPasswordSchema }) body: SetPassword,
    @Res({ passthrough: true }) response: Response,
  ): Promise<StaffView> {
    return this.startSession(response, await this.auth.setPassword(body));
  }

  @Post('password')
  @HttpCode(204)
  async changePassword(
    @CurrentStaff() staff: StaffView,
    @Req() request: Request,
    @Body({ schema: ChangePasswordSchema }) body: ChangePassword,
  ): Promise<void> {
    await this.auth.changePassword(staff, readSessionToken(request) ?? '', body);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(
    @Req() request: Request,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const token = readSessionToken(request);
    if (token !== null) await this.auth.logout(token);
    response.clearCookie(SESSION_COOKIE, this.cookie);
  }

  @Get('me')
  me(@CurrentStaff() staff: StaffView): StaffView {
    return staff;
  }

  private startSession(
    response: Response,
    { token, staff }: { token: string; staff: StaffView },
  ): StaffView {
    response.cookie(SESSION_COOKIE, token, { ...this.cookie, maxAge: SESSION_LIFETIME_MS });
    return staff;
  }
}

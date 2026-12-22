import { Body, Controller, Get, HttpCode, Inject, Post, Req, Res } from '@nestjs/common';
import { LoginSchema, type Login, type StaffView } from '@one-inbox/shared';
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
    const { token, staff } = await this.auth.login(login);
    response.cookie(SESSION_COOKIE, token, { ...this.cookie, maxAge: SESSION_LIFETIME_MS });
    return staff;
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
}

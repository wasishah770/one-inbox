import {
  Controller,
  Get,
  HttpCode,
  Inject,
  NotFoundException,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request } from 'express';
import { Public } from '../auth/auth.guard.js';
import { hasBearerToken } from '../auth/bearer.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { JobWorker } from './job-worker.service.js';

/** For Vercel's daily job, which picks up messages that were left behind. */
@Public()
@Controller('jobs')
export class JobsController {
  constructor(
    private readonly worker: JobWorker,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  /** A GET request, because that is what Vercel sends. Repeating it does no harm. */
  @Get('run')
  @HttpCode(202)
  run(@Req() request: Request): { started: true } {
    if (this.env.cronSecret === null) throw new NotFoundException();
    if (!hasBearerToken(request, this.env.cronSecret)) throw new UnauthorizedException();
    this.worker.kick();
    return { started: true };
  }
}

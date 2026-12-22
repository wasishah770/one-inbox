import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { createPgAdapter } from './pg-adapter.js';

/** Prisma client for the API. Connects on first use and closes its pool on shutdown. */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(APP_ENV) env: AppEnv) {
    super({ adapter: createPgAdapter(env.databaseUrl, env.onVercel) });
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}

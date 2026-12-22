import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { BackgroundTime, UnlimitedTime, VercelTime } from './background-time.js';
import { JobWorker } from './job-worker.service.js';
import { JobsController } from './jobs.controller.js';

@Module({
  imports: [AgentModule],
  controllers: [JobsController],
  providers: [
    JobWorker,
    {
      provide: BackgroundTime,
      inject: [APP_ENV],
      useFactory: ({ onVercel }: AppEnv): BackgroundTime =>
        onVercel ? new VercelTime() : new UnlimitedTime(),
    },
  ],
  exports: [JobWorker],
})
export class JobsModule {}

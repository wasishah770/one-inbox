import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module.js';
import { JobWorker } from './job-worker.service.js';

@Module({
  imports: [AgentModule],
  providers: [JobWorker],
  exports: [JobWorker],
})
export class JobsModule {}

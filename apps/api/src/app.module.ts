import { Module } from '@nestjs/common';
import { AgentModule } from './agent/agent.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { InboxModule } from './inbox/inbox.module.js';

@Module({
  imports: [ConfigModule, DatabaseModule, HealthModule, AgentModule, InboxModule],
})
export class AppModule {}

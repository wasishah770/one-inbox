import { Module } from '@nestjs/common';
import { AgentModule } from './agent/agent.module.js';
import { AuthModule } from './auth/auth.module.js';
import { ChatModule } from './chat/chat.module.js';
import { ConfigModule } from './config/config.module.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { InboxModule } from './inbox/inbox.module.js';
import { McpModule } from './mcp/mcp.module.js';
import { RecordsModule } from './records/records.module.js';
import { ReviewModule } from './review/review.module.js';
import { TeamModule } from './team/team.module.js';

@Module({
  imports: [
    ConfigModule,
    DatabaseModule,
    AuthModule,
    HealthModule,
    AgentModule,
    InboxModule,
    ReviewModule,
    ChatModule,
    RecordsModule,
    TeamModule,
    McpModule,
  ],
})
export class AppModule {}

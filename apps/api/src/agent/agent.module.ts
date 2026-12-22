import { Module } from '@nestjs/common';
import Groq from 'groq-sdk';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { LookupModule } from '../lookup/lookup.module.js';
import { AgentService } from './agent.service.js';
import { ChatModel } from './chat-model.js';
import { GroqChatModel } from './groq-chat-model.js';
import { MessageProcessor } from './message-processor.service.js';

@Module({
  imports: [LookupModule],
  providers: [
    {
      provide: ChatModel,
      inject: [APP_ENV],
      useFactory: (env: AppEnv): ChatModel =>
        new GroqChatModel(new Groq({ apiKey: env.groqApiKey, timeout: 60_000, maxRetries: 2 })),
    },
    AgentService,
    MessageProcessor,
  ],
  exports: [MessageProcessor],
})
export class AgentModule {}

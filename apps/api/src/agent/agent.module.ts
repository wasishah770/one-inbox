import { Module } from '@nestjs/common';
import { Groq } from 'groq-sdk';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { FilesModule } from '../files/files.module.js';
import { LookupModule } from '../lookup/lookup.module.js';
import { AgentService } from './agent.service.js';
import { withoutLongWaits } from './ai-limit.js';
import { AttachmentReader } from './attachment-reader.service.js';
import { ChatModel } from './chat-model.js';
import { GroqChatModel } from './groq-chat-model.js';
import { GroqMediaReader } from './groq-media-reader.js';
import { MediaReader } from './media-reader.js';
import { MessageProcessor } from './message-processor.service.js';

@Module({
  imports: [LookupModule, FilesModule],
  providers: [
    {
      provide: Groq,
      inject: [APP_ENV],
      useFactory: (env: AppEnv) =>
        new Groq({
          apiKey: env.groqApiKey,
          timeout: 60_000,
          maxRetries: 2,
          fetch: withoutLongWaits(fetch),
        }),
    },
    {
      provide: ChatModel,
      inject: [Groq],
      useFactory: (groq: Groq): ChatModel => new GroqChatModel(groq),
    },
    {
      provide: MediaReader,
      inject: [Groq],
      useFactory: (groq: Groq): MediaReader => new GroqMediaReader(groq),
    },
    AgentService,
    AttachmentReader,
    MessageProcessor,
  ],
  exports: [MessageProcessor],
})
export class AgentModule {}

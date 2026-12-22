import { Module } from '@nestjs/common';
import { InboxModule } from '../inbox/inbox.module.js';
import { JobsModule } from '../jobs/jobs.module.js';
import { ReviewModule } from '../review/review.module.js';
import { ChatController } from './chat.controller.js';
import { ChatService } from './chat.service.js';

/** The public page where senders write to us and answer our questions. */
@Module({
  imports: [InboxModule, JobsModule, ReviewModule],
  controllers: [ChatController],
  providers: [ChatService],
})
export class ChatModule {}

import { Module } from '@nestjs/common';
import { LookupModule } from '../lookup/lookup.module.js';
import { ReviewController } from './review.controller.js';
import { ReviewService } from './review.service.js';

@Module({
  imports: [LookupModule],
  controllers: [ReviewController],
  providers: [ReviewService],
})
export class ReviewModule {}

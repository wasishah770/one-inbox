import { Module } from '@nestjs/common';
import { LookupService } from './lookup.service.js';

@Module({
  providers: [LookupService],
  exports: [LookupService],
})
export class LookupModule {}

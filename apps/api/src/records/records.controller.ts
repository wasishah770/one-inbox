import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import {
  CloseRecordSchema,
  ListRecordsSchema,
  type CloseRecord,
  type ListRecords,
  type RecordDetail,
  type RecordPage,
  type StaffView,
} from '@one-inbox/shared';
import { CurrentStaff } from '../auth/auth.guard.js';
import { RecordsService } from './records.service.js';

@Controller('records')
export class RecordsController {
  constructor(private readonly records: RecordsService) {}

  @Get()
  list(
    @CurrentStaff() staff: StaffView,
    @Query({ schema: ListRecordsSchema }) query: ListRecords,
  ): Promise<RecordPage> {
    return this.records.list(staff, query);
  }

  @Get(':id')
  get(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<RecordDetail> {
    return this.records.get(staff, id);
  }

  @Post(':id/close')
  @HttpCode(204)
  close(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: CloseRecordSchema }) close: CloseRecord,
  ): Promise<void> {
    return this.records.close(staff, id, close);
  }

  @Post(':id/reopen')
  @HttpCode(204)
  reopen(@CurrentStaff() staff: StaffView, @Param('id', ParseUUIDPipe) id: string): Promise<void> {
    return this.records.reopen(staff, id);
  }
}

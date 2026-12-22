import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApproveDraftSchema,
  EditDraftSchema,
  ListRecordsSchema,
  RejectDraftSchema,
  type ApproveDraft,
  type EditDraft,
  type ListRecords,
  type RecordPage,
  type RejectDraft,
  type StaffView,
} from '@one-inbox/shared';
import { CurrentStaff } from '../auth/auth.guard.js';
import { ReviewService } from './review.service.js';

@Controller()
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Patch('drafts/:id')
  @HttpCode(204)
  edit(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: EditDraftSchema }) edit: EditDraft,
  ): Promise<void> {
    return this.review.edit(staff, id, edit);
  }

  @Post('drafts/:id/approve')
  @HttpCode(200)
  async approve(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: ApproveDraftSchema }) { version }: ApproveDraft,
  ): Promise<{ reference: string }> {
    return { reference: await this.review.approve(staff, id, version) };
  }

  @Post('drafts/:id/reject')
  @HttpCode(204)
  reject(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: RejectDraftSchema }) rejection: RejectDraft,
  ): Promise<void> {
    return this.review.reject(staff, id, rejection);
  }

  @Get('records')
  records(
    @CurrentStaff() staff: StaffView,
    @Query({ schema: ListRecordsSchema }) query: ListRecords,
  ): Promise<RecordPage> {
    return this.review.listRecords(staff, query);
  }
}

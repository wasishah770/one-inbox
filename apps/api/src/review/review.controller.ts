import { Body, Controller, HttpCode, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  ApproveDraftSchema,
  CreateDraftSchema,
  EditDraftSchema,
  RejectDraftSchema,
  ReplySchema,
  type ApproveDraft,
  type CreateDraft,
  type EditDraft,
  type RejectDraft,
  type Reply,
  type ReplyResult,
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

  @Post('drafts/:id/reopen')
  @HttpCode(204)
  reopen(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: ApproveDraftSchema }) { version }: ApproveDraft,
  ): Promise<void> {
    return this.review.reopen(staff, id, version);
  }

  @Post('drafts/:id/reply')
  @HttpCode(200)
  reply(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) id: string,
    @Body({ schema: ReplySchema }) reply: Reply,
  ): Promise<ReplyResult> {
    return this.review.reply(staff, id, reply);
  }

  @Post('messages/:id/drafts')
  @HttpCode(204)
  create(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) messageId: string,
    @Body({ schema: CreateDraftSchema }) draft: CreateDraft,
  ): Promise<void> {
    return this.review.create(staff, messageId, draft);
  }

  @Post('messages/:id/dismiss')
  @HttpCode(204)
  dismiss(
    @CurrentStaff() staff: StaffView,
    @Param('id', ParseUUIDPipe) messageId: string,
  ): Promise<void> {
    return this.review.dismiss(staff, messageId);
  }
}

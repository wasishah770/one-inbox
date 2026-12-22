import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  CreateMessageSchema,
  ListMessagesSchema,
  UPLOAD_LIMITS,
  type CreateMessage,
  type InboxOverview,
  type ListMessages,
  type MessageDetail,
  type MessagePage,
  type MessageReceipt,
  type StaffView,
} from '@one-inbox/shared';
import type { Response } from 'express';
import { CurrentStaff } from '../auth/auth.guard.js';
import { InboxService } from './inbox.service.js';

@Controller()
export class InboxController {
  constructor(private readonly inbox: InboxService) {}

  /** Accepts JSON, or a form with the same fields and up to four "files". */
  @Post('messages')
  @UseInterceptors(
    FilesInterceptor('files', UPLOAD_LIMITS.maxFiles, {
      limits: { fileSize: UPLOAD_LIMITS.maxTotalBytes, fields: 10, fieldSize: 64 * 1024 },
    }),
  )
  async receive(
    @CurrentStaff() staff: StaffView,
    @Body({ schema: CreateMessageSchema }) message: CreateMessage,
    @UploadedFiles() files: readonly { readonly buffer: Buffer }[] | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<MessageReceipt> {
    const receipt = await this.inbox.receive(
      staff,
      message,
      (files ?? []).map(({ buffer }) => buffer),
    );
    response.status(receipt.duplicate ? 200 : 201);
    return receipt;
  }

  @Get('overview')
  overview(): Promise<InboxOverview> {
    return this.inbox.overview();
  }

  @Get('messages')
  list(@Query({ schema: ListMessagesSchema }) query: ListMessages): Promise<MessagePage> {
    return this.inbox.list(query);
  }

  @Get('messages/:id')
  get(@Param('id', ParseUUIDPipe) id: string): Promise<MessageDetail> {
    return this.inbox.get(id);
  }

  @Post('messages/:id/process')
  @HttpCode(202)
  process(@Param('id', ParseUUIDPipe) id: string): Promise<MessageReceipt> {
    return this.inbox.process(id);
  }

  @Get('attachments/:id/content')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @Header('Cache-Control', 'private, max-age=3600')
  async content(@Param('id', ParseUUIDPipe) id: string): Promise<StreamableFile> {
    const { data, contentType } = await this.inbox.readAttachment(id);
    return new StreamableFile(data, { type: contentType, disposition: 'inline' });
  }
}

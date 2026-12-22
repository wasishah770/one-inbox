import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  StreamableFile,
  UploadedFiles,
  UseInterceptors,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import {
  ChatMessageSchema,
  UPLOAD_LIMITS,
  type ChatMessage,
  type ChatView,
} from '@one-inbox/shared';
import type { CookieOptions, Request, Response } from 'express';
import { Public, readCookie } from '../auth/auth.guard.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';
import { ChatService } from './chat.service.js';

export const CHAT_COOKIE = 'one_inbox_chat';
const CHAT_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

/** Open to everyone. A cookie, separate from the login of staff, stands for the conversation. */
@Public()
@Controller('chat')
export class ChatController {
  private readonly cookie: CookieOptions;

  constructor(
    private readonly chat: ChatService,
    @Inject(APP_ENV) env: AppEnv,
  ) {
    this.cookie = { httpOnly: true, sameSite: 'lax', secure: env.secureCookies, path: '/' };
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  read(@Req() request: Request): Promise<ChatView> {
    return this.chat.read(readCookie(request, CHAT_COOKIE));
  }

  /** Answers the open question, or sends a new message with up to four "files". */
  @Post()
  @HttpCode(200)
  @UseInterceptors(
    FilesInterceptor('files', UPLOAD_LIMITS.maxFiles, {
      limits: { fileSize: UPLOAD_LIMITS.maxTotalBytes, fields: 5, fieldSize: 16 * 1024 },
    }),
  )
  async send(
    @Req() request: Request,
    @Body({ schema: ChatMessageSchema }) message: ChatMessage,
    @UploadedFiles() files: readonly { readonly buffer: Buffer }[] | undefined,
    @Res({ passthrough: true }) response: Response,
  ): Promise<ChatView> {
    const uploads = (files ?? []).map(({ buffer }) => buffer);
    const token = await this.chat.send(readCookie(request, CHAT_COOKIE), message, uploads);
    response.cookie(CHAT_COOKIE, token, { ...this.cookie, maxAge: CHAT_LIFETIME_MS });
    return this.chat.read(token);
  }

  /** Lets the browser forget the conversation. Staff keep the messages. */
  @Post('leave')
  @HttpCode(204)
  leave(@Res({ passthrough: true }) response: Response): void {
    response.clearCookie(CHAT_COOKIE, this.cookie);
  }

  @Get('files/:id')
  @Header('X-Content-Type-Options', 'nosniff')
  @Header('Content-Security-Policy', "default-src 'none'; sandbox")
  @Header('Cache-Control', 'private, max-age=3600')
  async file(
    @Req() request: Request,
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<StreamableFile> {
    const { data, contentType } = await this.chat.readFile(readCookie(request, CHAT_COOKIE), id);
    return new StreamableFile(data, { type: contentType, disposition: 'inline' });
  }
}

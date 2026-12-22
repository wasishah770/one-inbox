import {
  Inject,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { hasBearerToken } from '../auth/bearer.js';
import { APP_ENV } from '../config/config.module.js';
import type { AppEnv } from '../config/env.js';

/**
 * Lets in only callers with the secret MCP token. Because every request needs it, a web page that
 * reaches this address through someone's browser gets nothing either.
 */
@Injectable()
export class McpGuard implements CanActivate {
  constructor(@Inject(APP_ENV) private readonly env: AppEnv) {}

  canActivate(context: ExecutionContext): boolean {
    // Without a token the MCP server is switched off, not open.
    if (this.env.mcpToken === null) throw new NotFoundException();

    const http = context.switchToHttp();
    if (!hasBearerToken(http.getRequest<Request>(), this.env.mcpToken)) {
      http.getResponse<Response>().setHeader('WWW-Authenticate', 'Bearer');
      throw new UnauthorizedException('A valid MCP token is required');
    }
    return true;
  }
}

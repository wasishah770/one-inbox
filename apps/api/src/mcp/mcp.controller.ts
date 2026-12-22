import { All, Controller, Logger, Req, Res, UseGuards } from '@nestjs/common';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler } from '@modelcontextprotocol/server';
import type { Request, Response } from 'express';
import { Public } from '../auth/auth.guard.js';
import { McpGuard } from './mcp.guard.js';
import { McpService } from './mcp.service.js';

/** The MCP server, at /mcp. It has its own token, because its callers are programs, not staff. */
@Public()
@UseGuards(McpGuard)
@Controller('mcp')
export class McpController {
  private readonly logger = new Logger(McpController.name);
  private readonly handler: ReturnType<typeof toNodeHandler>;

  constructor(mcp: McpService) {
    const onerror = (error: Error) => {
      this.logger.warn(`MCP request refused: ${error.message}`);
    };
    // No sessions: each request stands alone, as on Vercel, where functions share no memory.
    const handler = createMcpHandler(() => mcp.createServer(), { onerror });
    this.handler = toNodeHandler(handler, { onerror });
  }

  @All()
  async handle(@Req() request: Request, @Res() response: Response): Promise<void> {
    await this.handler(request, response, request.body);
  }
}

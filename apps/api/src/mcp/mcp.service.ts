import { Injectable, Logger } from '@nestjs/common';
import { McpServer } from '@modelcontextprotocol/server';
import { pakistanDate } from '../agent/message-processor.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { LookupService } from '../lookup/lookup.service.js';
import { LOOKUP_TOOLS, type LookupTool } from '../lookup/lookup.tools.js';

const INSTRUCTIONS =
  'Read-only facts from the registers of Itehad Town, a housing society in Pakistan: plots, ' +
  'owners, dealers and dues. Amounts are whole Pakistani rupees and dates are YYYY-MM-DD. ' +
  'Nothing can be created, changed or approved here; staff do that in One Inbox.';

/**
 * Offers the agent's own lookup tools to other AI applications. They come from one list, so both
 * always have the same abilities, and every one of them only reads.
 */
@Injectable()
export class McpService {
  private readonly logger = new Logger(McpService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
  ) {}

  /** A server for one request. Nothing is kept between requests. */
  createServer(): McpServer {
    const server = new McpServer(
      { name: 'one-inbox', version: '1.0.0' },
      { instructions: INSTRUCTIONS },
    );
    for (const tool of LOOKUP_TOOLS) {
      server.registerTool(
        tool.name,
        {
          description: tool.description,
          inputSchema: tool.inputSchema,
          annotations: { readOnlyHint: true, openWorldHint: false },
        },
        (args) => this.call(tool, args),
      );
    }
    return server;
  }

  private async call(tool: LookupTool, args: Record<string, unknown>) {
    try {
      const context = { lookup: this.lookup, today: pakistanDate(new Date()) };
      const result = await tool.run(args, context);
      // Nobody gets an answer that was not written down.
      await this.prisma.auditLog.create({
        data: {
          actorType: 'SYSTEM',
          actorId: 'mcp',
          action: 'mcp.tool_called',
          entityType: 'mcp_tool',
          entityId: tool.name,
          data: { arguments: args as Prisma.InputJsonObject },
        },
      });
      return { content: [{ type: 'text' as const, text: JSON.stringify(result) }] };
    } catch (error) {
      // The caller must not see internal details, such as those of a database error.
      this.logger.error(
        `MCP tool ${tool.name} failed`,
        error instanceof Error ? error.stack : undefined,
      );
      return {
        isError: true,
        content: [{ type: 'text' as const, text: 'The lookup failed. Please try again later.' }],
      };
    }
  }
}

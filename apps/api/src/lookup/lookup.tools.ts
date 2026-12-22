import { z } from 'zod';
import type { LookupService } from './lookup.service.js';

export interface ToolContext {
  readonly lookup: LookupService;
  /** The day the message was received in Pakistan, as an ISO date. */
  readonly today: string;
}

export interface LookupTool {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: z.ZodObject;
  /** Validates the arguments, then runs the lookup. Throws a ZodError if they are invalid. */
  run(args: unknown, context: ToolContext): Promise<unknown>;
}

function defineTool<T extends z.ZodObject>(tool: {
  name: string;
  description: string;
  inputSchema: T;
  handler: (args: z.output<T>, context: ToolContext) => Promise<unknown>;
}): LookupTool {
  const { handler, ...definition } = tool;
  return {
    ...definition,
    run: async (args, context) => handler(tool.inputSchema.parse(args), context),
  };
}

const plotCode = z.string().min(1).max(30).describe('e.g. A-118');
const name = z.string().max(120).nullish();
const phone = z.string().max(20).nullish();

/**
 * The only things the agent and MCP clients can do. All of them read; none can create, change or
 * approve anything, so a message that tricks the model still cannot alter a record.
 */
export const LOOKUP_TOOLS: readonly LookupTool[] = [
  defineTool({
    name: 'get_plot',
    description: 'Size, status, list price and owner of one plot.',
    inputSchema: z.strictObject({ plotCode }),
    handler: async (args, { lookup }) =>
      (await lookup.getPlot(args.plotCode)) ?? { error: 'No such plot' },
  }),
  defineTool({
    name: 'get_dues',
    description: 'Overdue installments, late fees, next due date and latest payments of one plot.',
    inputSchema: z.strictObject({ plotCode }),
    handler: async (args, { lookup, today }) =>
      (await lookup.getDues(args.plotCode, today)) ?? { error: 'No such plot' },
  }),
  defineTool({
    name: 'search_available_plots',
    description: 'Plots for sale, filtered by block, size and maximum price.',
    inputSchema: z.strictObject({
      block: z.string().max(4).nullish(),
      sizeMarla: z.number().int().positive().nullish(),
      maxPricePkr: z.number().int().positive().nullish(),
    }),
    handler: (args, { lookup }) => lookup.searchAvailablePlots(args),
  }),
  defineTool({
    name: 'find_owners',
    description: 'Registered plot owners by name or phone. Several people can share a name.',
    inputSchema: z.strictObject({ name, phone }),
    handler: async (args, { lookup }) => ({ owners: await lookup.findOwners(args) }),
  }),
  defineTool({
    name: 'find_dealers',
    description: 'Registered dealers by name, agency or phone.',
    inputSchema: z.strictObject({ name, agencyName: name, phone }),
    handler: async (args, { lookup }) => ({ dealers: await lookup.findDealers(args) }),
  }),
];

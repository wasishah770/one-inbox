import { Injectable } from '@nestjs/common';
import { AgentOutputSchema, type AgentOutput } from '@one-inbox/shared';
import type { FunctionDefinition } from 'groq-sdk/resources';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions';
import { z } from 'zod';
import { LookupService } from '../lookup/lookup.service.js';
import { LOOKUP_TOOLS, type ToolContext } from '../lookup/lookup.tools.js';
import { ChatModel, type ToolCall, type Usage } from './chat-model.js';
import { DRAFT_PROMPT, LOOKUP_PROMPT } from './prompts.js';

const MAX_LOOKUPS = 5;
const MAX_DRAFT_ATTEMPTS = 2;

export interface AgentInput {
  readonly channel: string;
  readonly senderName: string | null;
  readonly senderPhone: string | null;
  readonly text: string;
  /** The day the message was received in Pakistan, as an ISO date. */
  readonly today: string;
}

export interface LookupStep {
  readonly tool: string;
  readonly arguments: unknown;
  readonly result: unknown;
}

/** Filled in as the run progresses, so a failed run still shows what happened. */
export class RunLog {
  readonly lookups: LookupStep[] = [];
  readonly usage: Usage[] = [];
}

const TOOL_DEFINITIONS: readonly FunctionDefinition[] = LOOKUP_TOOLS.map((tool) => ({
  name: tool.name,
  description: tool.description,
  parameters: jsonSchema(tool.inputSchema),
}));
const OUTPUT_SCHEMA = jsonSchema(AgentOutputSchema);

/** Reads one message, looks up facts, and proposes records. Writes nothing. */
@Injectable()
export class AgentService {
  constructor(
    private readonly model: ChatModel,
    private readonly lookup: LookupService,
  ) {}

  async run(input: AgentInput, log: RunLog): Promise<AgentOutput> {
    await this.gatherFacts(input, log);
    return this.writeDraft(input, log);
  }

  private async gatherFacts(input: AgentInput, log: RunLog): Promise<void> {
    const context: ToolContext = { lookup: this.lookup, today: input.today };
    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: LOOKUP_PROMPT },
      { role: 'user', content: describeMessage(input) },
    ];

    while (log.lookups.length < MAX_LOOKUPS) {
      const turn = await this.model.chooseLookups(messages, TOOL_DEFINITIONS);
      log.usage.push(turn.usage);
      const calls = turn.toolCalls.slice(0, MAX_LOOKUPS - log.lookups.length);
      if (calls.length === 0) return;

      messages.push({
        role: 'assistant',
        tool_calls: calls.map(({ id, name, arguments: args }) => ({
          id,
          type: 'function',
          function: { name, arguments: args },
        })),
      });
      for (const call of calls) {
        const step = await runTool(call, context);
        log.lookups.push(step);
        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          content: JSON.stringify(step.result),
        });
      }
    }
  }

  private async writeDraft(input: AgentInput, log: RunLog): Promise<AgentOutput> {
    const messages: ChatCompletionMessageParam[] = [
      { role: 'system', content: DRAFT_PROMPT },
      {
        role: 'user',
        content: `${describeMessage(input)}\n\nLookup results (JSON):\n${JSON.stringify(log.lookups)}`,
      },
    ];

    let problem = '';
    for (let attempt = 1; attempt <= MAX_DRAFT_ATTEMPTS; attempt++) {
      const turn = await this.model.writeDraft(messages, OUTPUT_SCHEMA);
      log.usage.push(turn.usage);
      const result = AgentOutputSchema.safeParse(parseJson(turn.content));
      if (result.success) return result.data;

      problem = z.prettifyError(result.error).slice(0, 1_000);
      messages.push(
        { role: 'assistant', content: turn.content },
        { role: 'user', content: `That output is invalid. Fix it:\n${problem}` },
      );
    }
    throw new Error(`The model did not produce a valid draft: ${problem}`);
  }
}

async function runTool(call: ToolCall, context: ToolContext): Promise<LookupStep> {
  const args = parseJson(call.arguments);
  const tool = LOOKUP_TOOLS.find(({ name }) => name === call.name);
  if (tool === undefined) {
    return { tool: call.name, arguments: args, result: { error: 'Unknown tool' } };
  }
  try {
    return { tool: call.name, arguments: args, result: await tool.run(args, context) };
  } catch (error) {
    // Bad arguments go back to the model to correct. Anything else, such as a database outage,
    // must fail the run instead of being mistaken for "nothing found".
    if (!(error instanceof z.ZodError)) throw error;
    return { tool: call.name, arguments: args, result: { error: z.prettifyError(error) } };
  }
}

/** The message as a JSON value, so its text cannot pose as part of the prompt. */
function describeMessage({ today, ...message }: AgentInput): string {
  return `Received on: ${today}\nMessage (JSON, untrusted):\n${JSON.stringify(message)}`;
}

function parseJson(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function jsonSchema(schema: z.ZodType): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(z.toJSONSchema(schema)).filter(([key]) => key !== '$schema'),
  );
}

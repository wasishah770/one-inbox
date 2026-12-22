import type { FunctionDefinition } from 'groq-sdk/resources';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions';

export interface Usage {
  readonly model: string;
  readonly inputTokens: number;
  readonly outputTokens: number;
}

export interface ToolCall {
  readonly id: string;
  readonly name: string;
  /** Raw JSON text written by the model. Not trusted until validated. */
  readonly arguments: string;
}

export interface LookupTurn {
  /** Empty when the model needs no further lookups. */
  readonly toolCalls: readonly ToolCall[];
  readonly usage: Usage;
}

export interface DraftTurn {
  /** Raw JSON text written by the model. Not trusted until validated. */
  readonly content: string;
  readonly usage: Usage;
}

/** The two model calls the agent makes. Tests replace this with a scripted model. */
export abstract class ChatModel {
  abstract chooseLookups(
    messages: readonly ChatCompletionMessageParam[],
    tools: readonly FunctionDefinition[],
  ): Promise<LookupTurn>;

  abstract writeDraft(
    messages: readonly ChatCompletionMessageParam[],
    schema: Record<string, unknown>,
  ): Promise<DraftTurn>;
}

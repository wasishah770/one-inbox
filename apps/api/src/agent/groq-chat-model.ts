import { Logger } from '@nestjs/common';
import { APIError, type Groq } from 'groq-sdk';
import type { FunctionDefinition } from 'groq-sdk/resources';
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
} from 'groq-sdk/resources/chat/completions';
import { z } from 'zod';
import { asLimitError } from './ai-limit.js';
import { ChatModel, type DraftTurn, type LookupTurn, type Usage } from './chat-model.js';

// The free tier limits each model separately (100 requests a day, 8,000 tokens a minute), so the
// two jobs use two models: the small one makes the several cheap lookup calls, the large one
// writes the final draft. Each is the other's fallback.
export const LOOKUP_MODEL = 'openai/gpt-oss-20b';
export const DRAFT_MODEL = 'openai/gpt-oss-120b';

type Request = Omit<ChatCompletionCreateParamsNonStreaming, 'model'>;

export class GroqChatModel extends ChatModel {
  private readonly logger = new Logger(GroqChatModel.name);

  constructor(private readonly groq: Groq) {
    super();
  }

  async chooseLookups(
    messages: readonly ChatCompletionMessageParam[],
    tools: readonly FunctionDefinition[],
  ): Promise<LookupTurn> {
    const completion = await this.complete([LOOKUP_MODEL, DRAFT_MODEL], {
      messages: [...messages],
      tools: tools.map((definition) => ({ type: 'function', function: definition })),
      tool_choice: 'auto',
      reasoning_effort: 'low',
      temperature: 0,
      max_completion_tokens: 800,
    });
    return {
      toolCalls: (completion.choices[0]?.message.tool_calls ?? []).map((call) => ({
        id: call.id,
        name: call.function.name,
        arguments: call.function.arguments,
      })),
      usage: usageOf(completion),
    };
  }

  async writeDraft(
    messages: readonly ChatCompletionMessageParam[],
    schema: Record<string, unknown>,
  ): Promise<DraftTurn> {
    let completion: ChatCompletion;
    try {
      completion = await this.complete([DRAFT_MODEL, LOOKUP_MODEL], {
        messages: [...messages],
        response_format: {
          type: 'json_schema',
          json_schema: { name: 'proposed_records', strict: true, schema },
        },
        reasoning_effort: 'medium',
        temperature: 0,
        max_completion_tokens: 3_000,
      });
    } catch (error) {
      // Groq checks the output against the schema and refuses it if it does not match. Hand the
      // refused text to the caller, whose own validation tells the model exactly what to fix.
      const refused = refusedDraft(error);
      if (refused === null) throw error;
      return { content: refused, usage: { model: DRAFT_MODEL, inputTokens: 0, outputTokens: 0 } };
    }
    return { content: completion.choices[0]?.message.content ?? '', usage: usageOf(completion) };
  }

  /**
   * Tries each model in turn. The SDK already retries short rate limits, timeouts and server
   * errors, so reaching the second model means the first is really unavailable, or it produced
   * output that Groq rejected. Only when no model has any allowance left, that is the reason given.
   */
  private async complete(models: readonly string[], request: Request): Promise<ChatCompletion> {
    const errors: Error[] = [];
    for (const model of models) {
      try {
        return await this.groq.chat.completions.create({ ...request, model });
      } catch (error) {
        // A bad key fails the same way on every model.
        if (!(error instanceof APIError) || error.status === 401 || error.status === 403) {
          throw error;
        }
        if (refusedDraft(error) !== null) throw error;
        this.logger.warn(`${model} failed with status ${String(error.status ?? 'none')}`);
        errors.push(error);
      }
    }
    const other = errors.find((error) => asLimitError(error) === null);
    throw other ?? asLimitError(errors[0]) ?? new Error('No model was asked');
  }
}

const RefusedDraftSchema = z.object({
  error: z.object({
    code: z.literal('json_validate_failed'),
    failed_generation: z.string().min(1),
  }),
});

function refusedDraft(error: unknown): string | null {
  if (!(error instanceof APIError)) return null;
  const parsed = RefusedDraftSchema.safeParse(error.error);
  return parsed.success ? parsed.data.error.failed_generation : null;
}

function usageOf(completion: ChatCompletion): Usage {
  return {
    model: completion.model,
    inputTokens: completion.usage?.prompt_tokens ?? 0,
    outputTokens: completion.usage?.completion_tokens ?? 0,
  };
}

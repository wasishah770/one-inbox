import type { AgentOutput } from '@one-inbox/shared';
import type { ChatCompletionMessageParam } from 'groq-sdk/resources/chat/completions';
import { ChatModel, type DraftTurn, type LookupTurn } from '../src/agent/chat-model.js';

export type Lookup = readonly [tool: string, args: unknown];

/** Answers with prepared lookups and drafts; fails when it runs out of drafts. */
export class ScriptedModel extends ChatModel {
  lookups: Lookup[] = [];
  drafts: (AgentOutput | string)[] = [];
  /** Why it fails when it runs out of drafts. */
  failure = new Error('Groq is unavailable');
  /** Every conversation the model was shown. */
  readonly seen: string[] = [];

  chooseLookups(messages: readonly ChatCompletionMessageParam[]): Promise<LookupTurn> {
    this.seen.push(JSON.stringify(messages));
    const next = this.lookups.shift();
    return Promise.resolve({
      toolCalls:
        next === undefined
          ? []
          : [{ id: 'call', name: next[0], arguments: JSON.stringify(next[1]) }],
      usage: { model: 'small', inputTokens: 100, outputTokens: 10 },
    });
  }

  writeDraft(messages: readonly ChatCompletionMessageParam[]): Promise<DraftTurn> {
    this.seen.push(JSON.stringify(messages));
    const next = this.drafts.shift();
    if (next === undefined) return Promise.reject(this.failure);
    return Promise.resolve({
      content: typeof next === 'string' ? next : JSON.stringify(next),
      usage: { model: 'large', inputTokens: 200, outputTokens: 20 },
    });
  }
}

/** A complete answer about a buyer. */
export const SAMPLE_LEAD: AgentOutput = {
  ordersToSystem: [],
  records: [
    {
      recordType: 'LEAD',
      payload: {
        plotCode: null,
        name: null,
        phone: '0312-9988776',
        sizeMarla: 5,
        preferredBlock: null,
        budgetMinPkr: null,
        budgetMaxPkr: null,
        source: null,
        callRequested: true,
      },
      summary: 'Wants a 5 marla plot',
      openQuestions: [],
    },
  ],
};

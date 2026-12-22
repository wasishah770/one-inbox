import { Logger } from '@nestjs/common';
import { Groq } from 'groq-sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { GroqChatModel } from './groq-chat-model.js';

interface SentRequest {
  model: string;
  tools?: unknown;
  response_format?: { json_schema: { strict: boolean } };
}

/** Stands for HTTP 400 because the output did not match the schema. */
const REFUSED = -400;

/** A model whose HTTP calls are answered in order by the given statuses. */
function modelWith(...statuses: number[]) {
  const sent: SentRequest[] = [];
  const fetch = (_url: unknown, init?: { body?: unknown }): Promise<Response> => {
    const request = JSON.parse(String(init?.body)) as SentRequest;
    sent.push(request);
    const status = statuses[sent.length - 1] ?? 200;
    const body =
      status === 200
        ? {
            model: request.model,
            choices: [{ message: { content: '{"ok":true}' } }],
            usage: { prompt_tokens: 10, completion_tokens: 5 },
          }
        : status === REFUSED
          ? { error: { code: 'json_validate_failed', failed_generation: '{"records":[]}' } }
          : { error: { message: 'failed' } };
    return Promise.resolve(Response.json(body, { status: status === REFUSED ? 400 : status }));
  };
  const groq = new Groq({ apiKey: 'test-key', maxRetries: 0, fetch });
  return { model: new GroqChatModel(groq), sent };
}

const messages = [{ role: 'user' as const, content: 'hello' }];

beforeAll(() => {
  Logger.overrideLogger(false);
});

describe('GroqChatModel', () => {
  it('writes drafts with the large model and a strict schema, without tools', async () => {
    const { model, sent } = modelWith(200);
    const turn = await model.writeDraft(messages, {});
    expect(turn).toEqual({
      content: '{"ok":true}',
      usage: { model: 'openai/gpt-oss-120b', inputTokens: 10, outputTokens: 5 },
    });
    expect(sent[0]?.response_format?.json_schema.strict).toBe(true);
    expect(sent[0]?.tools).toBeUndefined();
  });

  it.each([429, 503, 400])('falls back to the other model on HTTP %i', async (status) => {
    const { model, sent } = modelWith(status, 200);
    const turn = await model.chooseLookups(messages, []);
    expect(turn).toMatchObject({ toolCalls: [], usage: { model: 'openai/gpt-oss-120b' } });
    expect(sent.map((request) => request.model)).toEqual([
      'openai/gpt-oss-20b',
      'openai/gpt-oss-120b',
    ]);
  });

  it('returns output that Groq refused, so the agent can have it corrected', async () => {
    const { model, sent } = modelWith(REFUSED);
    expect((await model.writeDraft(messages, {})).content).toBe('{"records":[]}');
    expect(sent).toHaveLength(1);
  });

  it('does not retry another model when the API key is rejected', async () => {
    const { model, sent } = modelWith(401);
    await expect(model.writeDraft(messages, {})).rejects.toMatchObject({ status: 401 });
    expect(sent).toHaveLength(1);
  });

  it('fails when both models fail', async () => {
    const { model } = modelWith(429, 429);
    await expect(model.writeDraft(messages, {})).rejects.toMatchObject({ status: 429 });
  });
});

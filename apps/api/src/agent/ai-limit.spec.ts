import { Logger } from '@nestjs/common';
import { Groq } from 'groq-sdk';
import { beforeAll, describe, expect, it } from 'vitest';
import { AiLimitError, withoutLongWaits } from './ai-limit.js';
import { GroqChatModel } from './groq-chat-model.js';
import { GroqMediaReader } from './groq-media-reader.js';

// The wording of Groq's own answers.
const perDay = 'Rate limit reached for model `x` on requests per day (RPD): Limit 100, Used 100.';
const perMinute = 'Rate limit reached for model `x` on tokens per minute (TPM): Limit 8000.';

interface Answer {
  readonly status: number;
  readonly message: string;
  readonly retryAfter?: string;
}

/** A Groq client that gets these errors, one after the other. */
function groqWith(...answers: Answer[]): Groq {
  const fetch = (): Promise<Response> => {
    const { status, message, retryAfter } = answers.shift() ?? { status: 500, message: 'none' };
    const headers = retryAfter === undefined ? {} : { 'retry-after': retryAfter };
    return Promise.resolve(Response.json({ error: { message } }, { status, headers }));
  };
  return new Groq({ apiKey: 'test-key', maxRetries: 0, fetch });
}
const failure = (groq: Groq) =>
  new GroqChatModel(groq).writeDraft([{ role: 'user', content: 'hello' }], {}).then(
    () => null,
    (error: unknown) => error,
  );

beforeAll(() => {
  Logger.overrideLogger(false);
});

describe('a used-up allowance', () => {
  const daily = { status: 429, message: perDay };

  it('is recognised when no model has any left', async () => {
    const error = await failure(groqWith(daily, daily));
    expect(error).toBeInstanceOf(AiLimitError);
    expect((error as Error).message).toContain('requests per day');
  });

  it('is recognised by a long waiting time as well', async () => {
    const long = { status: 429, message: 'Slow down', retryAfter: '864' };
    expect(await failure(groqWith(long, long))).toBeInstanceOf(AiLimitError);
  });

  it.each([
    ['a short limit', { status: 429, message: perMinute, retryAfter: '12' }],
    ['a failure', { status: 503, message: 'Unavailable' }],
  ])('is not the reason when one model has %s, which passes soon', async (_name, other) => {
    expect(await failure(groqWith(daily, other))).not.toBeInstanceOf(AiLimitError);
    expect(await failure(groqWith(other, daily))).not.toBeInstanceOf(AiLimitError);
  });

  // Without this, the SDK would sleep for the 864 seconds and the test would time out.
  it('is reported at once, although the SDK is set to try again', async () => {
    const requests: string[] = [];
    const answer = (wait: string) => (url: string | URL | Request) => {
      requests.push(url instanceof Request ? url.url : String(url));
      const headers = { 'retry-after': wait };
      return Promise.resolve(
        Response.json({ error: { message: perDay } }, { status: 429, headers }),
      );
    };
    const groq = (wait: string) =>
      new Groq({ apiKey: 'test-key', maxRetries: 2, fetch: withoutLongWaits(answer(wait)) });

    expect(await failure(groq('864'))).toBeInstanceOf(AiLimitError);
    expect(requests).toHaveLength(2); // one for each model
    requests.length = 0;
    await failure(groq('0.01'));
    expect(requests).toHaveLength(6); // a short wait is still waited out
  });

  it('is recognised when reading an image', async () => {
    const image = { data: Buffer.from('x'), contentType: 'image/png', name: 'slip.png' };
    const reader = new GroqMediaReader(groqWith(daily));
    await expect(reader.readImage(image)).rejects.toBeInstanceOf(AiLimitError);
  });
});

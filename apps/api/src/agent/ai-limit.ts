import { APIError } from 'groq-sdk';

/** A limit that lasts longer than this cannot be waited out by trying again. */
const SHORT_WAIT_SECONDS = 60;

/**
 * The allowance at the AI service is used up, for example 100 requests a day on the free plan.
 * Nothing is broken, and only time helps.
 */
export class AiLimitError extends Error {
  override readonly name = 'AiLimitError';
}

/** Tells a used-up allowance apart from a short pause between requests, which is retried. */
export function asLimitError(error: unknown): AiLimitError | null {
  if (!(error instanceof APIError) || error.status !== 429) return null;
  const headers = error.headers as Headers | undefined;
  const isLong = asksForLongWait(headers) || /per (day|hour)/i.test(error.message);
  return isLong ? new AiLimitError(error.message, { cause: error }) : null;
}

/**
 * The Groq SDK sleeps for as long as the service asks, which can be a quarter of an hour, and the
 * message would seem to be read all that time. This makes it report a long wait at once.
 */
export function withoutLongWaits(request: typeof fetch): typeof fetch {
  return async (input, init) => {
    const response = await request(input, init);
    if (response.ok || !asksForLongWait(response.headers)) return response;
    const { status, statusText } = response;
    const headers = new Headers(response.headers);
    headers.set('x-should-retry', 'false');
    return new Response(response.body, { status, statusText, headers });
  };
}

function asksForLongWait(headers: Headers | undefined): boolean {
  return Number(headers?.get('retry-after') ?? 0) > SHORT_WAIT_SECONDS;
}

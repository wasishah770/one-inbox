import type { MessageSummary } from '@one-inbox/shared';

/** Whether the AI is at work on a message, so that its page should look for the result. */
export function isReading({
  queued,
  pausedUntil,
  status,
}: Pick<MessageSummary, 'queued' | 'pausedUntil' | 'status'>): boolean {
  return pausedUntil === null && (queued || status === 'PROCESSING');
}

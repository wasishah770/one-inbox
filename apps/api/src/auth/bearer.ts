import { createHash, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

/** Whether a program that is not a staff member sent the right secret. */
export function hasBearerToken({ headers }: Pick<Request, 'headers'>, expected: string): boolean {
  const [, token] = /^Bearer (\S+)$/i.exec(headers.authorization ?? '') ?? [];
  return token !== undefined && isSame(token, expected);
}

/** Takes the same time wherever the difference is, so a secret cannot be guessed bit by bit. */
function isSame(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

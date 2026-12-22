import { createHash, randomBytes } from 'node:crypto';

/** 256 random bits, for session cookies and password links. */
export function createToken(): string {
  return randomBytes(32).toString('base64url');
}

/** Only hashes are stored, so a leaked database cannot be used to log in. */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

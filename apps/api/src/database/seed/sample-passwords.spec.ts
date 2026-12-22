import { describe, expect, it } from 'vitest';
import { chooseSamplePassword, LOCAL_DEMO_PASSWORD } from './sample-passwords.js';

const LOCAL = 'postgresql://u:p@localhost:5432/db';
const REMOTE = 'postgresql://u:p@ep-1.neon.tech/db';

describe('chooseSamplePassword', () => {
  it('uses the published demo password only on a local database', () => {
    expect(chooseSamplePassword(LOCAL, undefined)).toBe(LOCAL_DEMO_PASSWORD);
    expect(() => chooseSamplePassword(REMOTE, undefined)).toThrow(/SEED_STAFF_PASSWORD/);
    expect(chooseSamplePassword(REMOTE, 'a-long-own-password')).toBe('a-long-own-password');
  });

  it('refuses a short password', () => {
    expect(() => chooseSamplePassword(REMOTE, 'short')).toThrow(/12 characters/);
  });
});

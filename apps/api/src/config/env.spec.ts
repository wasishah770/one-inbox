import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const DATABASE_URL = 'postgresql://user:s3cret@localhost:5432/db';

describe('loadEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(loadEnv({ DATABASE_URL })).toEqual({
      nodeEnv: 'development',
      port: 3001,
      databaseUrl: DATABASE_URL,
    });
  });

  it('prefers the host-provided PORT over API_PORT', () => {
    expect(loadEnv({ DATABASE_URL, PORT: '8080', API_PORT: '3001' }).port).toBe(8080);
  });

  it('rejects an invalid port with a readable message', () => {
    expect(() => loadEnv({ DATABASE_URL, API_PORT: 'not-a-number' })).toThrow(
      /Invalid environment configuration: API_PORT/,
    );
    expect(() => loadEnv({ DATABASE_URL, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => loadEnv({ DATABASE_URL, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('requires DATABASE_URL', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL: must be set/);
  });

  it('rejects a non-Postgres DATABASE_URL without revealing its value', () => {
    const load = () => loadEnv({ DATABASE_URL: 'mysql://user:s3cret@localhost/db' });
    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/s3cret/);
  });
});

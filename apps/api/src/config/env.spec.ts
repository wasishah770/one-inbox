import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const DATABASE_URL = 'postgresql://user:s3cret@localhost:5432/db';
const GROQ_API_KEY = 'test-key';
const required = { DATABASE_URL, GROQ_API_KEY };

describe('loadEnv', () => {
  it('applies defaults when only the required variables are set', () => {
    expect(loadEnv(required)).toEqual({
      nodeEnv: 'development',
      port: 3001,
      databaseUrl: DATABASE_URL,
      groqApiKey: GROQ_API_KEY,
      uploadDir: expect.stringMatching(/[\\/]\.data[\\/]uploads$/) as unknown,
      mcpToken: null,
      secureCookies: false,
    });
  });

  it('prefers the host-provided PORT over API_PORT', () => {
    expect(loadEnv({ ...required, PORT: '8080', API_PORT: '3001' }).port).toBe(8080);
  });

  it('rejects an invalid port with a readable message', () => {
    expect(() => loadEnv({ ...required, API_PORT: 'not-a-number' })).toThrow(
      /Invalid environment configuration: API_PORT/,
    );
    expect(() => loadEnv({ ...required, PORT: '70000' })).toThrow(/PORT/);
  });

  it('rejects an unknown NODE_ENV', () => {
    expect(() => loadEnv({ ...required, NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('requires DATABASE_URL and GROQ_API_KEY', () => {
    expect(() => loadEnv({})).toThrow(/DATABASE_URL: must be set/);
    expect(() => loadEnv({ DATABASE_URL })).toThrow(/GROQ_API_KEY: must be set/);
  });

  it('switches the MCP server off without a token, and refuses a short one', () => {
    expect(loadEnv({ ...required, MCP_TOKEN: '' }).mcpToken).toBeNull();
    expect(loadEnv({ ...required, MCP_TOKEN: 'x'.repeat(32) }).mcpToken).toHaveLength(32);
    const short = () => loadEnv({ ...required, MCP_TOKEN: 'too-short' });
    expect(short).toThrow(/MCP_TOKEN: must have at least 32/);
    expect(short).not.toThrow(/too-short/);
  });

  it('rejects a non-Postgres DATABASE_URL without revealing its value', () => {
    const load = () => loadEnv({ ...required, DATABASE_URL: 'mysql://user:s3cret@localhost/db' });
    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/s3cret/);
  });
});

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
      cronSecret: null,
      onVercel: false,
      mail: null,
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

  it('uses secure cookies in production, unless it runs on this computer', () => {
    const production = { ...required, NODE_ENV: 'production' };
    expect(loadEnv(production).secureCookies).toBe(true);
    expect(loadEnv({ ...production, SECURE_COOKIES: 'false' }).secureCookies).toBe(false);
  });

  it('refuses to run on Vercel with settings that lose files or expose logins', () => {
    const vercel = { ...required, NODE_ENV: 'production', VERCEL: '1' };
    expect(() => loadEnv(vercel)).toThrow(/BLOB_STORE_ID: is missing/);
    expect(loadEnv({ ...vercel, BLOB_STORE_ID: 'store_1' }).onVercel).toBe(true);
    expect(loadEnv({ ...vercel, BLOB_READ_WRITE_TOKEN: 'token' }).onVercel).toBe(true);
    const insecure = { ...vercel, BLOB_STORE_ID: 'store_1', SECURE_COOKIES: 'false' };
    expect(() => loadEnv(insecure)).toThrow(/SECURE_COOKIES: must not be false/);
  });

  it('refuses a short secret for the daily job', () => {
    expect(() => loadEnv({ ...required, CRON_SECRET: 'short' })).toThrow(/CRON_SECRET/);
    expect(loadEnv({ ...required, CRON_SECRET: 'x'.repeat(16) }).cronSecret).toHaveLength(16);
  });

  describe('email', () => {
    const smtp = {
      SMTP_HOST: 'mail.example',
      SMTP_USER: 'inbox@mail.example',
      SMTP_PASS: 's3cret',
    };

    it('is off when the settings are empty', () => {
      const empty = { SMTP_HOST: '', SMTP_USER: '', SMTP_PASS: '' };
      expect(loadEnv({ ...required, ...empty }).mail).toBeNull();
    });

    it('has sensible defaults for the rest', () => {
      expect(loadEnv({ ...required, ...smtp }).mail).toEqual({
        host: 'mail.example',
        port: 587,
        address: 'inbox@mail.example',
        password: 's3cret',
        senderName: 'One Inbox',
        webOrigin: 'http://localhost:3000',
      });
      const WEB_URL = 'https://inbox.example/login';
      expect(loadEnv({ ...required, ...smtp, WEB_URL }).mail?.webOrigin).toBe(
        'https://inbox.example',
      );
    });

    it('names what is missing or wrong, never the values', () => {
      const load = (change: object) => () => loadEnv({ ...required, ...smtp, ...change });
      expect(load({ SMTP_PASS: '' })).toThrow(/SMTP_PASS: must be set to send emails/);
      expect(load({ SMTP_HOST: '' })).toThrow(/SMTP_HOST: must be set to send emails/);
      expect(load({ SMTP_HOST: '' })).not.toThrow(/s3cret/);
      expect(load({ SMTP_USER: 'not-an-address' })).toThrow(/SMTP_USER: must be an email address/);
      expect(load({ WEB_URL: 'javascript:alert(1)' })).toThrow(/WEB_URL: must be a web address/);
    });

    it('needs the web address in production, so links do not point at localhost', () => {
      const production = { ...required, ...smtp, NODE_ENV: 'production' };
      expect(() => loadEnv(production)).toThrow(/WEB_URL: must be set to send emails/);
      expect(() => loadEnv({ ...production, WEB_URL: 'https://inbox.example' })).not.toThrow();
    });
  });

  it('rejects a non-Postgres DATABASE_URL without revealing its value', () => {
    const load = () => loadEnv({ ...required, DATABASE_URL: 'mysql://user:s3cret@localhost/db' });
    expect(load).toThrow(/DATABASE_URL/);
    expect(load).not.toThrow(/s3cret/);
  });
});

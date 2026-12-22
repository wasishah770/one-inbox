// The script that prepares a hosted database. Uses a role of its own, not the one of the API.
import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appUrlTemplate, setUpAppRole } from '../../src/database/app-role/app-role.js';
import { TEST_DATABASE_URL_UNPOOLED } from '../database-urls.js';

const ROLE = 'one_inbox_role_test';
const FIRST = "first-'password'-".padEnd(30, 'x');
const SECOND = 'second-password-'.padEnd(30, 'x');

async function withClient<Result>(url: string, use: (client: Client) => Promise<Result>) {
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
    return await use(client);
  } finally {
    await client.end();
  }
}
const asOwner = (sql: string) =>
  withClient(TEST_DATABASE_URL_UNPOOLED, (client) => client.query(sql));
const asRole = (password: string, sql: string) => {
  const url = new URL(TEST_DATABASE_URL_UNPOOLED);
  url.username = ROLE;
  url.password = encodeURIComponent(password);
  return withClient(url.href, (client) => client.query(sql));
};
const removeRole = () =>
  asOwner(`DO $$ BEGIN
    IF EXISTS (SELECT FROM pg_roles WHERE rolname = '${ROLE}') THEN
      DROP OWNED BY ${ROLE};
      DROP ROLE ${ROLE};
    END IF;
  END $$`);

describe('setUpAppRole', () => {
  beforeAll(removeRole);
  afterAll(removeRole);

  it('creates a role that can work with rows but not with tables', async () => {
    await setUpAppRole(TEST_DATABASE_URL_UNPOOLED, FIRST, ROLE);
    await expect(asRole(FIRST, 'SELECT count(*) FROM messages')).resolves.toBeDefined();
    await expect(asRole(FIRST, 'UPDATE plots SET code = code WHERE false')).resolves.toBeDefined();
    for (const sql of [
      'DROP TABLE messages',
      'ALTER TABLE messages ADD COLUMN extra int',
      'CREATE TABLE extra (id int)',
      'TRUNCATE messages',
    ]) {
      await expect(asRole(FIRST, sql)).rejects.toThrow(/must be owner|permission denied/);
    }
  });

  it('gives the role a new password when it is run again', async () => {
    await setUpAppRole(TEST_DATABASE_URL_UNPOOLED, SECOND, ROLE);
    await expect(asRole(SECOND, 'SELECT 1')).resolves.toBeDefined();
    await expect(asRole(FIRST, 'SELECT 1')).rejects.toThrow(/password authentication failed/);
  });

  it('refuses a short password', async () => {
    await expect(setUpAppRole(TEST_DATABASE_URL_UNPOOLED, 'short', ROLE)).rejects.toThrow(
      /at least 24 characters/,
    );
  });
});

describe('appUrlTemplate', () => {
  it.each([
    'postgresql://owner:secret@ep-cool-sun-123.ap-southeast-1.aws.neon.tech/neondb?sslmode=require',
    'postgresql://owner:secret@ep-cool-sun-123-pooler.ap-southeast-1.aws.neon.tech/neondb',
  ])("points to Neon's pooler and never shows the password", (url) => {
    expect(appUrlTemplate(url)).toBe(
      'postgresql://one_inbox_app:<APP_DB_PASSWORD>@ep-cool-sun-123-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=verify-full',
    );
  });

  it('keeps the host and port of other databases', () => {
    expect(appUrlTemplate('postgresql://owner:secret@localhost:5432/one_inbox')).toBe(
      'postgresql://one_inbox_app:<APP_DB_PASSWORD>@localhost:5432/one_inbox',
    );
  });
});

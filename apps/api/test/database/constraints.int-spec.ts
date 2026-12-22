// Rules enforced by the database itself, whatever the application code does.
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEST_DATABASE_URL, TEST_DATABASE_URL_UNPOOLED } from '../database-urls.js';

const owner = new pg.Client({ connectionString: TEST_DATABASE_URL_UNPOOLED });
const app = new pg.Client({ connectionString: TEST_DATABASE_URL });

const INSUFFICIENT_PRIVILEGE = '42501';
const CHECK_VIOLATION = '23514';
const UNIQUE_VIOLATION = '23505';

beforeAll(async () => {
  await Promise.all([owner.connect(), app.connect()]);
});

afterAll(async () => {
  await Promise.all([owner.end(), app.end()]);
});

/** Runs the statements in a transaction that is always rolled back. */
async function inRollback(client: pg.Client, ...statements: string[]): Promise<void> {
  await client.query('BEGIN');
  try {
    for (const statement of statements) {
      await client.query(statement);
    }
  } finally {
    await client.query('ROLLBACK');
  }
}

describe('audit_log', () => {
  const insert = `INSERT INTO audit_log (id, actor_type, action, entity_type, entity_id)
                  VALUES (gen_random_uuid(), 'SYSTEM', 'test', 'test', 'append-only')`;

  it('accepts new entries from the application role', async () => {
    await expect(inRollback(app, insert)).resolves.toBeUndefined();
  });

  it.each([
    ['UPDATE', "UPDATE audit_log SET action = 'changed'"],
    ['DELETE', 'DELETE FROM audit_log'],
    ['TRUNCATE', 'TRUNCATE audit_log'],
  ])('rejects %s even from the schema owner', async (operation, statement) => {
    await expect(inRollback(owner, insert, statement)).rejects.toMatchObject({
      code: INSUFFICIENT_PRIVILEGE,
      message: `audit_log is append-only: ${operation} is not allowed`,
    });
  });
});

describe('application role', () => {
  it.each([
    ['drop a table', 'DROP TABLE plots'],
    ['alter a table', 'ALTER TABLE plots ADD COLUMN extra text'],
    ['create a table', 'CREATE TABLE extra (id int)'],
    ['truncate a table', 'TRUNCATE plots CASCADE'],
  ])('cannot %s', async (_name, statement) => {
    await expect(inRollback(app, statement)).rejects.toMatchObject({
      code: INSUFFICIENT_PRIVILEGE,
    });
  });
});

describe('data rules', () => {
  const insertPlot = (code: string, block: string, number: number, price: number) =>
    `INSERT INTO plots (id, code, block, number, size_marla, list_price_pkr, updated_at)
     VALUES (gen_random_uuid(), '${code}', '${block}', ${String(number)}, 5, ${String(price)}, now())`;
  const insertMessage = `INSERT INTO messages (id, channel, external_id, received_at, updated_at)
                         VALUES (gen_random_uuid(), 'WHATSAPP', 'duplicate-check', now(), now())`;

  it('rejects a plot code that does not match its block and number', async () => {
    await expect(inRollback(app, insertPlot('Z-2', 'Z', 1, 100))).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'plots_code_matches_block_number',
    });
  });

  it('rejects a negative price', async () => {
    await expect(inRollback(app, insertPlot('Z-1', 'Z', 1, -1))).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'plots_list_price_non_negative',
    });
  });

  it('rejects the same incoming message twice', async () => {
    await expect(inRollback(app, insertMessage, insertMessage)).rejects.toMatchObject({
      code: UNIQUE_VIOLATION,
    });
  });

  it('rejects an approved draft without a reviewer', async () => {
    await expect(
      inRollback(
        app,
        `WITH message AS (
           INSERT INTO messages (id, channel, received_at, updated_at)
           VALUES (gen_random_uuid(), 'WEB', now(), now()) RETURNING id
         )
         INSERT INTO drafts (id, message_id, department, record_type, payload, summary, status, updated_at)
         SELECT gen_random_uuid(), id, 'SALES', 'PLOT_BOOKING', '{}', 'test', 'APPROVED', now()
           FROM message`,
      ),
    ).rejects.toMatchObject({
      code: CHECK_VIOLATION,
      constraint: 'drafts_decided_has_reviewer',
    });
  });

  it('rejects a password link without an end, or stored as plain text', async () => {
    const setLink = (hash: string, expires: string) =>
      `UPDATE staff SET link_hash = '${hash}', link_expires_at = ${expires}
        WHERE email = 'sana.malik@staff.example'`;
    await expect(inRollback(app, setLink('a'.repeat(64), 'NULL'))).rejects.toMatchObject({
      constraint: 'staff_link_fields_together',
    });
    await expect(inRollback(app, setLink('plain-token', 'now()'))).rejects.toMatchObject({
      constraint: 'staff_link_hash_hex',
    });
  });
});

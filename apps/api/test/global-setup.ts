import { execFileSync } from 'node:child_process';
import { rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import pg from 'pg';
import { TEST_DATABASE_URL, TEST_DATABASE_URL_UNPOOLED } from './database-urls.js';
import { TEST_UPLOAD_DIR } from './upload-dir.js';

/** Applies migrations to the test database and empties it before the test run. */
export default async function setup(): Promise<() => Promise<void>> {
  // This setup deletes every row, so refuse anything that is not clearly a test database.
  for (const url of [TEST_DATABASE_URL, TEST_DATABASE_URL_UNPOOLED]) {
    const name = new URL(url).pathname.slice(1);
    if (!name.endsWith('_test')) {
      throw new Error(`Refusing to run tests against database "${name}": name must end in _test`);
    }
  }

  const client = new pg.Client({
    connectionString: TEST_DATABASE_URL_UNPOOLED,
    connectionTimeoutMillis: 5_000,
  });
  try {
    await client.connect();
  } catch (error) {
    throw new Error('Test database is not reachable. Start it with: docker compose up -d db', {
      cause: error,
    });
  }

  try {
    const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
    execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
      cwd: resolve(import.meta.dirname, '..'),
      env: { ...process.env, DATABASE_URL_UNPOOLED: TEST_DATABASE_URL_UNPOOLED },
      stdio: 'pipe',
    });

    // audit_log rejects TRUNCATE by design, so its rows stay; tests must not count them.
    const { rows } = await client.query<{ tables: string | null }>(
      `SELECT string_agg(quote_ident(tablename), ', ') AS tables
         FROM pg_tables
        WHERE schemaname = 'public' AND tablename NOT IN ('_prisma_migrations', 'audit_log')`,
    );
    const tables = rows[0]?.tables;
    if (tables) {
      await client.query(`TRUNCATE ${tables} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await client.end();
  }

  return () => rm(TEST_UPLOAD_DIR, { recursive: true, force: true });
}

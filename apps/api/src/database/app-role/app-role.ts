import { Client, escapeIdentifier, escapeLiteral } from 'pg';

export const APP_ROLE = 'one_inbox_app';
const MIN_PASSWORD_LENGTH = 24;

/**
 * Creates the role that the API connects as, or gives it a new password. It can read and write
 * rows but not change tables, so a bug or an injected query cannot drop or alter them. The local
 * database gets the same role from docker/postgres/init.
 */
export async function setUpAppRole(
  ownerUrl: string,
  password: string,
  role = APP_ROLE,
): Promise<void> {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(`APP_DB_PASSWORD must have at least ${String(MIN_PASSWORD_LENGTH)} characters`);
  }
  const client = new Client({ connectionString: ownerUrl, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    const name = escapeIdentifier(role);
    const { rowCount } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [role]);
    const verb = rowCount === 0 ? 'CREATE' : 'ALTER';
    await client.query('BEGIN');
    // Statements about roles take no parameters, so the password is escaped by the driver.
    await client.query(`${verb} ROLE ${name} LOGIN PASSWORD ${escapeLiteral(password)}`);
    for (const right of [
      `USAGE ON SCHEMA public`,
      `SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public`,
      `USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public`,
    ]) {
      await client.query(`GRANT ${right} TO ${name}`);
    }
    // The same for tables that later migrations create.
    for (const right of [
      'SELECT, INSERT, UPDATE, DELETE ON TABLES',
      'USAGE, SELECT ON SEQUENCES',
    ]) {
      await client.query(`ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ${right} TO ${name}`);
    }
    await client.query('COMMIT');
  } finally {
    // Also undoes an unfinished transaction.
    await client.end();
  }
}

/** The address for DATABASE_URL, with a gap for the password. Neon's pooler has its own host. */
export function appUrlTemplate(ownerUrl: string): string {
  const { hostname, port, pathname } = new URL(ownerUrl);
  const isNeon = hostname.endsWith('.neon.tech');
  const host = isNeon ? hostname.replace(/^([^.]+?)(-pooler)?\./, '$1-pooler.') : hostname;
  const suffix = isNeon ? '?sslmode=verify-full' : '';
  const place = port === '' ? host : `${host}:${port}`;
  return `postgresql://${APP_ROLE}:<APP_DB_PASSWORD>@${place}${pathname}${suffix}`;
}

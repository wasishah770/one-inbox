import { PrismaPg } from '@prisma/adapter-pg';
import { attachDatabasePool } from '@vercel/functions';
import { Pool } from 'pg';

/**
 * Connection settings shared by the API and the seed script. Without a connection timeout, `pg`
 * waits forever when the database is unreachable.
 */
export function createPgAdapter(connectionString: string, onVercel = false): PrismaPg {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: 10_000,
    // Several copies of the app can run on Vercel, and they share the database's connections.
    ...(onVercel ? { max: 5, idleTimeoutMillis: 5_000 } : {}),
  });
  // Closes unused connections before Vercel puts the app to sleep, which would leave them open.
  if (onVercel) attachDatabasePool(pool);
  return new PrismaPg(pool, { disposeExternalPool: true });
}

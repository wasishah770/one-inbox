import { PrismaPg } from '@prisma/adapter-pg';
import type { PoolConfig } from 'pg';

/**
 * Connection settings shared by the API and the seed script. Without a connection timeout, `pg`
 * waits forever when the database is unreachable.
 */
export function createPgAdapter(connectionString: string): PrismaPg {
  const config: PoolConfig = {
    connectionString,
    connectionTimeoutMillis: 10_000,
  };
  return new PrismaPg(config);
}

// Entry point for `pnpm db:seed`. Connects as the schema owner (DATABASE_URL_UNPOOLED).
import { loadLocalEnvFile } from '../../config/local-env-file.js';
import { PrismaClient } from '../../generated/prisma/client.js';
import { createPgAdapter } from '../pg-adapter.js';
import { seedDatabase } from './seed.js';

async function run(): Promise<void> {
  loadLocalEnvFile();
  const url = process.env.DATABASE_URL_UNPOOLED;
  if (url === undefined || url === '') {
    throw new Error('DATABASE_URL_UNPOOLED is not set');
  }
  const prisma = new PrismaClient({ adapter: createPgAdapter(url) });
  try {
    await seedDatabase(prisma);
    console.log('Sample data is in place.');
  } finally {
    await prisma.$disconnect();
  }
}

run().catch((error: unknown) => {
  console.error('Seeding failed', error);
  process.exitCode = 1;
});

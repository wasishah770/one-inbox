import { createHash, randomUUID } from 'node:crypto';
import { SESSION_COOKIE } from '../src/auth/auth.guard.js';
import { createPgAdapter } from '../src/database/pg-adapter.js';
import { seedDatabase } from '../src/database/seed/seed.js';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { TEST_DATABASE_URL_UNPOOLED } from './database-urls.js';

export async function seedSampleData(): Promise<void> {
  const prisma = new PrismaClient({ adapter: createPgAdapter(TEST_DATABASE_URL_UNPOOLED) });
  await seedDatabase(prisma);
  await prisma.$disconnect();
}

/** A logged-in browser's cookie. Skips the deliberately slow password check. */
export async function sessionCookie(
  prisma: PrismaClient,
  email: string,
  expiresAt = new Date(Date.now() + 60_000),
): Promise<string> {
  const token = randomUUID();
  await prisma.session.create({
    data: {
      tokenHash: createHash('sha256').update(token).digest('hex'),
      staff: { connect: { email } },
      expiresAt,
    },
  });
  return `${SESSION_COOKIE}=${token}`;
}

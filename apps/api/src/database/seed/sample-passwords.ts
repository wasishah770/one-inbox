import { hashPassword } from '../../auth/password.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { SEED_STAFF } from './sample-data.js';

/** Password of the sample staff on a local database. Never used on any other database. */
export const LOCAL_DEMO_PASSWORD = 'one-inbox-demo';

/** Lets the sample staff log in. A password that is already set is not changed. */
export async function setSamplePasswords(prisma: PrismaClient, password: string): Promise<number> {
  const staff = await prisma.staff.findMany({
    where: { email: { in: SEED_STAFF.map(({ email }) => email) }, passwordHash: null },
    select: { id: true },
  });
  for (const { id } of staff) {
    await prisma.staff.update({
      where: { id },
      data: { passwordHash: await hashPassword(password) },
    });
  }
  return staff.length;
}

/** On a database that others can reach, a password from the public repository is refused. */
export function chooseSamplePassword(databaseUrl: string, configured: string | undefined): string {
  if (configured !== undefined && configured !== '') {
    if (configured.length < 12) {
      throw new Error('SEED_STAFF_PASSWORD must have at least 12 characters');
    }
    return configured;
  }
  const { hostname } = new URL(databaseUrl);
  if (['localhost', '127.0.0.1', '[::1]', 'db'].includes(hostname)) return LOCAL_DEMO_PASSWORD;
  throw new Error('Set SEED_STAFF_PASSWORD to seed a database that is not on this computer');
}

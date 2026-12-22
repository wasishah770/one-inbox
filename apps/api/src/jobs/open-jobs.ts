import type { Prisma } from '../generated/prisma/client.js';

/** Jobs that will still read this message, or are reading it now. */
export function countOpenJobs(db: Prisma.TransactionClient, messageId: string): Promise<number> {
  return db.job.count({
    where: {
      status: { in: ['PENDING', 'RUNNING'] },
      payload: { path: ['messageId'], equals: messageId },
    },
  });
}

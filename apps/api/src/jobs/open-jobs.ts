import type { Prisma } from '../generated/prisma/client.js';

/** Why a job waits, kept in `lastError`: the allowance at the AI service is used up. */
export const AI_LIMIT = 'AI_LIMIT';

const paused = () =>
  ({ status: 'PENDING', lastError: AI_LIMIT, runAfter: { gt: new Date() } }) as const;

/** Jobs that will still read this message, or are reading it now. */
export function countOpenJobs(db: Prisma.TransactionClient, messageId: string): Promise<number> {
  return db.job.count({
    where: {
      status: { in: ['PENDING', 'RUNNING'] },
      payload: { path: ['messageId'], equals: messageId },
    },
  });
}

/** When the AI goes on reading, or null while its allowance is not used up. */
export async function aiPausedUntil(db: Prisma.TransactionClient): Promise<Date | null> {
  const job = await db.job.findFirst({ where: paused(), orderBy: { runAfter: 'desc' } });
  return job?.runAfter ?? null;
}

/** Lets staff go first with a message that only waits for the allowance of the AI. */
export async function cancelPausedJobs(
  tx: Prisma.TransactionClient,
  messageId: string,
): Promise<void> {
  await tx.job.updateMany({
    where: { ...paused(), payload: { path: ['messageId'], equals: messageId } },
    data: { status: 'FAILED' },
  });
}

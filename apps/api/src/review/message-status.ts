import type { Prisma } from '../generated/prisma/client.js';
import { statusOfDrafts } from '../inbox/visibility.js';

/** Brings the status of a message in line with its drafts. */
export async function updateMessageStatus(
  tx: Prisma.TransactionClient,
  messageId: string,
): Promise<void> {
  const drafts = await tx.draft.findMany({ where: { messageId }, select: { status: true } });
  await tx.message.update({
    where: { id: messageId },
    data: { status: statusOfDrafts(drafts) },
  });
}

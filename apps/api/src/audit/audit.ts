import type { StaffView } from '@one-inbox/shared';
import type { Prisma } from '../generated/prisma/client.js';

/** Writes down what a staff member did, in the same transaction as the change itself. */
export async function auditStaff(
  tx: Prisma.TransactionClient,
  staff: Pick<StaffView, 'id'>,
  action: string,
  entity: { readonly type: 'staff' | 'message' | 'draft' | 'record'; readonly id: string },
  data?: Prisma.InputJsonObject,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorType: 'STAFF',
      actorId: staff.id,
      action,
      entityType: entity.type,
      entityId: entity.id,
      ...(data === undefined ? {} : { data }),
    },
  });
}

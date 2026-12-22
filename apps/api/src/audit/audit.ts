import type { StaffView } from '@one-inbox/shared';
import type { Prisma } from '../generated/prisma/client.js';

interface Entity {
  readonly type: 'staff' | 'message' | 'draft' | 'record';
  readonly id: string;
}

/** Writes down what a staff member did, in the same transaction as the change itself. */
export async function auditStaff(
  tx: Prisma.TransactionClient,
  staff: Pick<StaffView, 'id'>,
  action: string,
  entity: Entity,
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

/** Writes down what somebody without an account did on our own page. */
export async function auditSender(
  tx: Prisma.TransactionClient,
  action: string,
  entity: Entity,
): Promise<void> {
  await tx.auditLog.create({
    data: { actorType: 'SENDER', action, entityType: entity.type, entityId: entity.id },
  });
}

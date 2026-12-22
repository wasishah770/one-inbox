import type { HistoryEntry } from '@one-inbox/shared';
import type { PrismaService } from '../database/prisma.service.js';
import type { Draft, DepartmentRecord } from '../generated/prisma/client.js';

/** What happened to a message, its visible drafts and their records, oldest first. */
export async function readHistory(
  prisma: PrismaService,
  messageId: string,
  drafts: readonly (Draft & { readonly record: DepartmentRecord | null })[],
): Promise<HistoryEntry[]> {
  const recordTypes = new Map(
    drafts.flatMap((draft) =>
      [draft.id, draft.record?.id]
        .filter((id) => id !== undefined)
        .map((id) => [id, draft.recordType] as const),
    ),
  );
  const entries = await prisma.auditLog.findMany({
    where: {
      OR: [
        { entityType: 'message', entityId: messageId },
        { entityType: { in: ['draft', 'record'] }, entityId: { in: [...recordTypes.keys()] } },
      ],
    },
    orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
  });
  const staffIds = entries.flatMap(({ actorType, actorId }) =>
    actorType === 'STAFF' && actorId !== null ? [actorId] : [],
  );
  const staff = await prisma.staff.findMany({ where: { id: { in: staffIds } } });
  const names = new Map(staff.map(({ id, fullName }) => [id, fullName]));
  return entries.map(({ occurredAt, actorType, actorId, action, entityId }) => ({
    at: occurredAt.toISOString(),
    who: actorType === 'SENDER' ? 'The sender' : (names.get(actorId ?? '') ?? null),
    action,
    recordType: recordTypes.get(entityId) ?? null,
  }));
}

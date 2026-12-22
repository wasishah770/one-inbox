import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  canReview,
  departmentScope,
  missingFields,
  RECORD_DEPARTMENT,
  RECORD_PAYLOAD_SCHEMAS,
  recordReference,
  type EditDraft,
  type ListRecords,
  type Proposal,
  type RecordPage,
  type RejectDraft,
  type StaffView,
} from '@one-inbox/shared';
import { MESSAGE_WARNINGS, recheckDraft } from '../agent/draft-checks.js';
import { pakistanDate } from '../agent/message-processor.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Draft, Prisma } from '../generated/prisma/client.js';
import { requestedDepartment, statusOfDrafts } from '../inbox/visibility.js';
import { LookupService } from '../lookup/lookup.service.js';

type Transaction = Prisma.TransactionClient;

/** Staff decisions on drafts. The only code that creates official records. */
@Injectable()
export class ReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
  ) {}

  async edit(staff: StaffView, draftId: string, edit: EditDraft): Promise<void> {
    const message = await this.prisma.message.findFirst({
      where: { drafts: { some: { id: draftId } } },
      select: { receivedAt: true },
    });
    if (message === null) throw new NotFoundException('Draft not found');
    const checked = await recheckDraft(edit, pakistanDate(message.receivedAt), this.lookup);

    await this.prisma.$transaction(async (tx) => {
      const draft = await openDraft(tx, staff, draftId, edit.version);
      const sameGaps =
        draft.recordType === edit.recordType &&
        missingFields(draft.recordType, readPayload(draft)).join() === checked.missing.join();
      await tx.draft.update({
        where: { id: draft.id },
        data: {
          recordType: edit.recordType,
          department: RECORD_DEPARTMENT[edit.recordType],
          summary: edit.summary,
          payload: checked.payload,
          // Keep the agent's own wording while the same details are still missing.
          openQuestions: sameGaps ? draft.openQuestions : checked.openQuestions,
          warnings: [
            ...draft.warnings.filter((warning) => MESSAGE_WARNINGS.has(warning)),
            ...checked.warnings,
          ],
          status: checked.missing.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW',
          version: { increment: 1 },
        },
      });
      await audit(tx, staff, 'draft.edited', draft, {
        before: { recordType: draft.recordType, summary: draft.summary, payload: draft.payload },
        after: { recordType: edit.recordType, summary: edit.summary, payload: checked.payload },
      });
      await updateMessageStatus(tx, draft.messageId);
    });
  }

  /** Turns the draft into an official record. Everything happens, or nothing does. */
  async approve(staff: StaffView, draftId: string, version: number): Promise<string> {
    return this.prisma.$transaction(async (tx) => {
      const draft = await openDraft(tx, staff, draftId, version);
      const payload = readPayload(draft);
      const missing = missingFields(draft.recordType, payload);
      if (missing.length > 0) {
        throw new UnprocessableEntityException({
          message: 'Some required details are missing',
          missing,
        });
      }

      const record = await tx.departmentRecord.create({
        data: {
          department: draft.department,
          recordType: draft.recordType,
          payload,
          summary: draft.summary,
          sourceDraftId: draft.id,
          messageId: draft.messageId,
          approvedById: staff.id,
          ...(await linkToRegister(tx, draft.recordType, payload)),
        },
      });
      await tx.draft.update({
        where: { id: draft.id },
        data: {
          status: 'APPROVED',
          reviewedById: staff.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      const reference = recordReference(record.department, record.serial);
      await audit(tx, staff, 'draft.approved', draft, { reference, recordId: record.id });
      await updateMessageStatus(tx, draft.messageId);
      return reference;
    });
  }

  async reject(staff: StaffView, draftId: string, { version, reason }: RejectDraft): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const draft = await openDraft(tx, staff, draftId, version);
      await tx.draft.update({
        where: { id: draft.id },
        data: {
          status: 'REJECTED',
          reviewedById: staff.id,
          reviewedAt: new Date(),
          reviewNote: reason,
          version: { increment: 1 },
        },
      });
      await audit(tx, staff, 'draft.rejected', draft, { reason });
      await updateMessageStatus(tx, draft.messageId);
    });
  }

  async listRecords(
    staff: StaffView,
    { department: requested, limit, cursor }: ListRecords,
  ): Promise<RecordPage> {
    const department = requestedDepartment(staff, requested) ?? departmentScope(staff);
    const rows = await this.prisma.departmentRecord.findMany({
      where: department === null ? {} : { department },
      orderBy: { serial: 'desc' },
      take: limit + 1,
      ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
      include: { approvedBy: true, plot: true },
    });
    const items = rows.slice(0, limit).map((row) => ({
      id: row.id,
      reference: recordReference(row.department, row.serial),
      department: row.department,
      recordType: row.recordType,
      summary: row.summary,
      plotCode: row.plot?.code ?? null,
      approvedBy: row.approvedBy.fullName,
      approvedAt: row.approvedAt.toISOString(),
      messageId: row.messageId,
    }));
    return { items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
  }
}

/** Loads a draft for a decision, holding its message so that decisions happen one at a time. */
async function openDraft(
  tx: Transaction,
  staff: StaffView,
  draftId: string,
  version: number,
): Promise<Draft> {
  await tx.$queryRaw`
    SELECT messages.id FROM messages JOIN drafts ON drafts.message_id = messages.id
     WHERE drafts.id = ${draftId}::uuid FOR UPDATE OF messages`;
  const draft = await tx.draft.findUnique({ where: { id: draftId } });
  if (draft === null) throw new NotFoundException('Draft not found');
  if (!canReview(staff, draft.department)) {
    throw new ForbiddenException('This draft belongs to another department');
  }
  if (draft.status === 'APPROVED' || draft.status === 'REJECTED') {
    throw new ConflictException('This draft was already decided');
  }
  if (draft.version !== version) {
    throw new ConflictException('Someone changed this draft. Reload the page to see it.');
  }
  return draft;
}

function readPayload(draft: Draft): Proposal['payload'] {
  return RECORD_PAYLOAD_SCHEMAS[draft.recordType].parse(draft.payload);
}

/** Connects the record to the plot, owner and dealer it names, and reserves a booked plot. */
async function linkToRegister(
  tx: Transaction,
  recordType: Proposal['recordType'],
  payload: Proposal['payload'],
): Promise<{ plotId: string | null; ownerId: string | null; dealerId: string | null }> {
  const code = 'plotCode' in payload ? payload.plotCode : null;
  const plot = code === null ? null : await tx.plot.findUnique({ where: { code } });

  let dealerId: string | null = null;
  if (recordType === 'PLOT_BOOKING' && 'dealerName' in payload) {
    if (plot === null) {
      throw new ConflictException(`Plot ${code ?? ''} is not in the plot register`);
    }
    // The condition makes this safe when two people approve bookings of one plot together.
    const reserved = await tx.plot.updateMany({
      where: { id: plot.id, status: 'AVAILABLE' },
      data: { status: 'BOOKED' },
    });
    if (reserved.count === 0) {
      throw new ConflictException(`Plot ${plot.code} is no longer available`);
    }
    if (payload.dealerName !== null && payload.dealerAgency !== null) {
      const dealers = await tx.dealer.findMany({
        where: {
          name: { equals: payload.dealerName, mode: 'insensitive' },
          agencyName: { equals: payload.dealerAgency, mode: 'insensitive' },
        },
        take: 2,
      });
      if (dealers.length === 1) dealerId = dealers[0]?.id ?? null;
    }
  }
  return { plotId: plot?.id ?? null, ownerId: plot?.ownerId ?? null, dealerId };
}

async function updateMessageStatus(tx: Transaction, messageId: string): Promise<void> {
  const drafts = await tx.draft.findMany({ where: { messageId }, select: { status: true } });
  await tx.message.update({
    where: { id: messageId },
    data: { status: statusOfDrafts(drafts) },
  });
}

async function audit(
  tx: Transaction,
  staff: StaffView,
  action: string,
  draft: Draft,
  data: Prisma.InputJsonObject,
): Promise<void> {
  await tx.auditLog.create({
    data: {
      actorType: 'STAFF',
      actorId: staff.id,
      action,
      entityType: 'draft',
      entityId: draft.id,
      data,
    },
  });
}

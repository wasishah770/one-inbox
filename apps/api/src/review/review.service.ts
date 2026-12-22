import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  canReview,
  missingFields,
  RECORD_DEPARTMENT,
  RECORD_PAYLOAD_SCHEMAS,
  recordReference,
  type CreateDraft,
  type EditDraft,
  type Proposal,
  type RejectDraft,
  type Reply,
  type ReplyResult,
  type StaffView,
} from '@one-inbox/shared';
import { MESSAGE_WARNINGS, recheckDraft } from '../agent/draft-checks.js';
import { MessageProcessor, pakistanDate } from '../agent/message-processor.service.js';
import { auditStaff } from '../audit/audit.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Draft, Prisma } from '../generated/prisma/client.js';
import { cancelPausedJobs, countOpenJobs } from '../jobs/open-jobs.js';
import { statusOfDrafts, visibleMessages } from '../inbox/visibility.js';
import { LookupService } from '../lookup/lookup.service.js';

type Transaction = Prisma.TransactionClient;

/** Staff decisions on drafts. The only code that creates official records. */
@Injectable()
export class ReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lookup: LookupService,
    private readonly processor: MessageProcessor,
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
      await auditDraft(tx, staff, 'draft.edited', draft, {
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
      await auditDraft(tx, staff, 'draft.approved', draft, { reference, recordId: record.id });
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
      await auditDraft(tx, staff, 'draft.rejected', draft, { reason });
      await updateMessageStatus(tx, draft.messageId);
    });
  }

  /** Takes back a rejection, so that the draft waits for a decision again. */
  async reopen(staff: StaffView, draftId: string, version: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const draft = await lockDraft(tx, staff, draftId, version);
      if (draft.status !== 'REJECTED') {
        throw new ConflictException('Only a rejected draft can be opened again');
      }
      const missing = missingFields(draft.recordType, readPayload(draft));
      await tx.draft.update({
        where: { id: draft.id },
        data: {
          status: missing.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW',
          reviewedById: null,
          reviewedAt: null,
          reviewNote: null,
          version: { increment: 1 },
        },
      });
      await auditDraft(tx, staff, 'draft.reopened', draft);
      await updateMessageStatus(tx, draft.messageId);
    });
  }

  /** Adds a draft that staff wrote, for a message the AI could not read or read incompletely. */
  async create(staff: StaffView, messageId: string, draft: CreateDraft): Promise<void> {
    const message = await this.prisma.message.findFirst({
      where: { id: messageId, ...visibleMessages(staff) },
      select: { receivedAt: true },
    });
    if (message === null) throw new NotFoundException('Message not found');
    const checked = await recheckDraft(draft, pakistanDate(message.receivedAt), this.lookup);

    await this.prisma.$transaction(async (tx) => {
      await lockIdleMessage(tx, messageId);
      const created = await tx.draft.create({
        data: {
          messageId,
          recordType: draft.recordType,
          department: RECORD_DEPARTMENT[draft.recordType],
          summary: draft.summary,
          payload: checked.payload,
          openQuestions: checked.openQuestions,
          warnings: checked.warnings,
          status: checked.missing.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW',
        },
      });
      await auditDraft(tx, staff, 'draft.created', created);
      await updateMessageStatus(tx, messageId);
    });
  }

  /**
   * Stores the sender's answer and lets the agent fill the details that are still empty. What is
   * already in the draft is never changed. The answer is kept even when the agent fails, and then
   * staff fill in the details themselves.
   */
  async reply(staff: StaffView, draftId: string, { version, text }: Reply): Promise<ReplyResult> {
    const draft = await this.prisma.$transaction(async (tx) => {
      const open = await openDraft(tx, staff, draftId, version);
      await tx.messageReply.create({
        data: { messageId: open.messageId, body: text, addedById: staff.id },
      });
      const message = { type: 'message', id: open.messageId } as const;
      await auditStaff(tx, staff, 'message.reply_added', message);
      return open;
    });

    const answer = await this.processor.readReply(draft, text);
    if (answer === null || answer === 'limited') {
      const stillMissing = draft.openQuestions.length;
      return { read: false, aiLimited: answer === 'limited', stillMissing };
    }

    await this.prisma.$transaction(async (tx) => {
      await openDraft(tx, staff, draftId, version);
      await tx.draft.update({
        where: { id: draftId },
        data: {
          payload: answer.payload,
          summary: answer.summary,
          openQuestions: answer.openQuestions,
          warnings: answer.warnings,
          status: answer.openQuestions.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW',
          version: { increment: 1 },
        },
      });
      await tx.auditLog.create({
        data: {
          actorType: 'AGENT',
          action: 'draft.answer_filled',
          entityType: 'draft',
          entityId: draftId,
          data: { before: draft.payload ?? {}, after: answer.payload },
        },
      });
      await updateMessageStatus(tx, draft.messageId);
    });
    return { read: true, aiLimited: false, stillMissing: answer.openQuestions.length };
  }

  /** Closes a message that needs no record, such as spam or a photo nobody can read. */
  async dismiss(staff: StaffView, messageId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const where = { id: messageId, ...visibleMessages(staff) };
      if ((await tx.message.count({ where })) === 0) {
        throw new NotFoundException('Message not found');
      }
      await lockIdleMessage(tx, messageId);
      if ((await tx.draft.count({ where: { messageId } })) > 0) {
        throw new ConflictException('This message has drafts. Approve or reject them instead.');
      }
      await tx.message.update({ where: { id: messageId }, data: { status: 'COMPLETED' } });
      await auditStaff(tx, staff, 'message.dismissed', { type: 'message', id: messageId });
    });
  }
}

/** Waits for its turn on a message, and refuses if the AI is reading it or is about to. */
async function lockIdleMessage(tx: Transaction, id: string): Promise<void> {
  const [message] = await tx.$queryRaw<{ status: string }[]>`
    SELECT status::text AS status FROM messages WHERE id = ${id}::uuid FOR UPDATE`;
  await cancelPausedJobs(tx, id);
  if (message?.status === 'PROCESSING' || (await countOpenJobs(tx, id)) > 0) {
    throw new ConflictException('The AI is reading this message. Please wait a moment.');
  }
}

/** Loads an undecided draft for a change. */
async function openDraft(
  tx: Transaction,
  staff: StaffView,
  draftId: string,
  version: number,
): Promise<Draft> {
  const draft = await lockDraft(tx, staff, draftId, version);
  if (draft.status === 'APPROVED' || draft.status === 'REJECTED') {
    throw new ConflictException('This draft was already decided');
  }
  return draft;
}

/** Loads a draft, holding its message so that decisions happen one at a time. */
async function lockDraft(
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

function auditDraft(
  tx: Transaction,
  staff: StaffView,
  action: string,
  draft: Draft,
  data?: Prisma.InputJsonObject,
): Promise<void> {
  return auditStaff(tx, staff, action, { type: 'draft', id: draft.id }, data);
}

import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  PayloadTooLargeException,
  UnsupportedMediaTypeException,
} from '@nestjs/common';
import {
  canReview,
  DEPARTMENT_CODES,
  departmentScope,
  normalizePkPhone,
  normalizePlotCode,
  RECORD_PAYLOAD_SCHEMAS,
  recordReference,
  STAGES,
  UPLOAD_LIMITS,
  type CreateMessage,
  type Department,
  type InboxOverview,
  type ListMessages,
  type MessageDetail,
  type MessagePage,
  type MessageReceipt,
  type OverviewQuery,
  type Stage,
  type StaffView,
} from '@one-inbox/shared';
import { z } from 'zod';
import { auditSender, auditStaff } from '../audit/audit.js';
import { isUniqueViolation } from '../database/errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { FileStorage } from '../files/file-storage.js';
import { detectFileType, type FileType } from '../files/file-type.js';
import type { Prisma } from '../generated/prisma/client.js';
import { JobWorker } from '../jobs/job-worker.service.js';
import {
  AI_LIMIT,
  aiPausedUntil,
  countOpenJobs,
  findQueued,
  type Queued,
} from '../jobs/open-jobs.js';
import { readHistory } from './history.js';
import {
  messagesInStage,
  requestedDepartment,
  statusFor,
  visibleDrafts,
  visibleMessages,
} from './visibility.js';

const PREVIEW_LENGTH = 160;

interface StoredFile {
  readonly data: Buffer;
  readonly contentType: string;
}

interface CheckedFile {
  readonly data: Buffer;
  readonly type: FileType;
  readonly sha256: string;
}

/** Somebody who writes on our own page. The hash stands for their conversation. */
export interface ChatSender {
  readonly chatHash: string;
}

const TraceSchema = z.array(
  z.object({ tool: z.string(), arguments: z.unknown(), result: z.unknown() }),
);

@Injectable()
export class InboxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly worker: JobWorker,
  ) {}

  /**
   * Stores a message and its files, and queues it for the agent in the same transaction. It comes
   * from staff, or from a sender on our own page.
   */
  async receive(
    from: StaffView | ChatSender,
    message: CreateMessage,
    uploads: readonly Buffer[],
  ): Promise<MessageReceipt> {
    const files = checkFiles(uploads);
    if (message.body === undefined && files.length === 0) {
      throw new BadRequestException('Send a text, a voice note or an image');
    }
    const existing = await this.findDuplicate(message);
    if (existing !== null) return existing;

    const savedPaths: string[] = [];
    try {
      const attachments: Prisma.AttachmentCreateWithoutMessageInput[] = [];
      for (const { data, type, sha256 } of files) {
        const storagePath = await this.storage.save(data, type.extension);
        savedPaths.push(storagePath);
        attachments.push({
          kind: type.kind,
          contentType: type.contentType,
          sizeBytes: data.length,
          sha256,
          storagePath,
        });
      }
      const created = await this.prisma.$transaction(async (tx) => {
        const row = await tx.message.create({
          data: {
            channel: message.channel,
            externalId: message.externalId ?? null,
            senderName: message.senderName ?? null,
            senderPhone: message.senderPhone ?? null,
            senderEmail: message.senderEmail ?? null,
            body: message.body ?? null,
            chatHash: 'chatHash' in from ? from.chatHash : null,
            receivedAt: new Date(),
            attachments: { create: attachments },
          },
        });
        await enqueue(tx, row.id);
        const entity = { type: 'message', id: row.id } as const;
        if ('chatHash' in from) {
          await auditSender(tx, 'chat.message_sent', entity);
        } else {
          const data = { channel: row.channel, attachments: attachments.length };
          await auditStaff(tx, from, 'message.received', entity, data);
        }
        return row;
      });
      this.worker.kick();
      return { id: created.id, status: created.status, duplicate: false };
    } catch (error) {
      // The message was not stored, so its files must not stay behind.
      await Promise.all(savedPaths.map((path) => this.storage.delete(path)));
      // The same message arrived twice at the same moment and the other one was stored first.
      if (isUniqueViolation(error)) {
        const stored = await this.findDuplicate(message);
        if (stored !== null) return stored;
      }
      throw error;
    }
  }

  /** Counts for the inbox. A department narrows the steps, but not what waits elsewhere. */
  async overview(
    staff: StaffView,
    { department: requested }: OverviewQuery,
  ): Promise<InboxOverview> {
    const chosen = requestedDepartment(staff, requested);
    const department = chosen ?? departmentScope(staff);
    const [pausedUntil, rows, ...counts] = await Promise.all([
      aiPausedUntil(this.prisma),
      this.prisma.draft.groupBy({
        by: ['department'],
        where: { status: { in: ['PENDING_REVIEW', 'NEEDS_INFO'] }, ...visibleDrafts(staff) },
        _count: true,
      }),
      ...STAGES.map((stage) =>
        this.prisma.message.count({
          where: { AND: [messagesInStage(department, stage), withDraftFor(chosen)] },
        }),
      ),
    ]);
    const stages = Object.fromEntries(
      STAGES.map((stage, index) => [stage, counts[index] ?? 0]),
    ) as Record<Stage, number>;
    const waiting = Object.fromEntries(
      DEPARTMENT_CODES.filter((code) => canReview(staff, code)).map((code) => [
        code,
        rows.find(({ department }) => department === code)?._count ?? 0,
      ]),
    ) as InboxOverview['waiting'];
    return { stages, waiting, aiPausedUntil: pausedUntil?.toISOString() ?? null };
  }

  async list(
    staff: StaffView,
    { stage, department: requested, q, page, limit }: ListMessages,
  ): Promise<MessagePage> {
    const department = requestedDepartment(staff, requested);
    const where: Prisma.MessageWhereInput = {
      AND: [
        visibleMessages(staff),
        stage === undefined ? {} : messagesInStage(department ?? departmentScope(staff), stage),
        withDraftFor(department),
        q === undefined ? {} : matching(staff, q),
      ],
    };
    const [total, rows] = await Promise.all([
      this.prisma.message.count({ where }),
      this.prisma.message.findMany({
        where,
        orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
        include: {
          attachments: { select: { extractedText: true }, orderBy: { createdAt: 'asc' } },
          drafts: { where: visibleDrafts(staff), orderBy: { id: 'asc' } },
        },
      }),
    ]);
    const queued = await findQueued(
      this.prisma,
      rows.map(({ id }) => id),
    );
    this.wakeFor(queued);
    const items = rows.map((row) => ({
      id: row.id,
      channel: row.channel,
      senderName: row.senderName,
      senderPhone: row.senderPhone,
      preview: shorten(
        row.body ?? row.attachments.find((item) => item.extractedText)?.extractedText ?? '',
      ),
      receivedAt: row.receivedAt.toISOString(),
      status: statusFor(staff, row),
      queued: queued.has(row.id),
      pausedUntil: queued.get(row.id)?.toISOString() ?? null,
      attachmentCount: row.attachments.length,
      drafts: row.drafts.map(({ id, department, recordType, summary, payload, status }) => ({
        id,
        department,
        recordType,
        summary,
        status,
        plotCode: RECORD_PAYLOAD_SCHEMAS[recordType].parse(payload).plotCode,
      })),
    }));
    return { items, total };
  }

  async get(staff: StaffView, id: string): Promise<MessageDetail> {
    const row = await this.prisma.message.findFirst({
      where: { id, ...visibleMessages(staff) },
      include: {
        attachments: { orderBy: { createdAt: 'asc' } },
        drafts: {
          where: visibleDrafts(staff),
          orderBy: { id: 'asc' },
          include: { reviewedBy: true, record: true },
        },
        agentRuns: { orderBy: { startedAt: 'desc' }, take: 1 },
        replies: { orderBy: { createdAt: 'asc' }, include: { addedBy: true } },
      },
    });
    if (row === null) throw new NotFoundException('Message not found');
    const queued = await findQueued(this.prisma, [id]);
    this.wakeFor(queued);
    return {
      id: row.id,
      channel: row.channel,
      senderName: row.senderName,
      senderPhone: row.senderPhone,
      senderEmail: row.senderEmail,
      fromChat: row.chatHash !== null,
      queued: queued.has(id),
      pausedUntil: queued.get(id)?.toISOString() ?? null,
      body: row.body,
      receivedAt: row.receivedAt.toISOString(),
      status: statusFor(staff, row),
      attachments: row.attachments.map((item) => ({
        id: item.id,
        kind: item.kind,
        contentType: item.contentType,
        sizeBytes: item.sizeBytes,
        extractedText: item.extractedText,
        extractionStatus: item.extractionStatus,
      })),
      drafts: row.drafts.map((draft) => ({
        id: draft.id,
        department: draft.department,
        recordType: draft.recordType,
        payload: RECORD_PAYLOAD_SCHEMAS[draft.recordType].parse(draft.payload),
        summary: draft.summary,
        openQuestions: draft.openQuestions,
        warnings: draft.warnings,
        status: draft.status,
        version: draft.version,
        reviewedBy: draft.reviewedBy?.fullName ?? null,
        reviewNote: draft.reviewNote,
        record:
          draft.record === null
            ? null
            : {
                id: draft.record.id,
                reference: recordReference(draft.record.department, draft.record.serial),
                status: draft.record.status,
              },
      })),
      replies: row.replies.map(({ id: replyId, body, questions, addedBy, createdAt }) => ({
        id: replyId,
        body,
        questions,
        addedBy: addedBy?.fullName ?? null,
        createdAt: createdAt.toISOString(),
      })),
      history: await readHistory(this.prisma, id, row.drafts),
      lookups: TraceSchema.parse(row.agentRuns[0]?.trace ?? []),
    };
  }

  /** Queues a message that failed, or one that was never queued, such as sample data. */
  async process(staff: StaffView, id: string): Promise<MessageReceipt> {
    const visible = await this.prisma.message.count({ where: { id, ...visibleMessages(staff) } });
    if (visible === 0) throw new NotFoundException('Message not found');
    await this.prisma.$transaction(async (tx) => {
      // Locks the message, so two clicks cannot queue it twice.
      const rows = await tx.$queryRaw<{ status: string }[]>`
        SELECT status::text AS status FROM messages WHERE id = ${id}::uuid FOR UPDATE`;
      const status = rows[0]?.status;
      if (status === undefined) throw new NotFoundException('Message not found');
      if ((await countOpenJobs(tx, id)) > 0)
        throw new ConflictException('This message is already waiting');
      if (status !== 'RECEIVED' && status !== 'FAILED') {
        throw new ConflictException('This message was already processed');
      }
      await tx.message.update({ where: { id }, data: { status: 'RECEIVED' } });
      await enqueue(tx, id);
    });
    this.worker.kick();
    return { id, status: 'RECEIVED', duplicate: false };
  }

  readAttachment(staff: StaffView, id: string): Promise<StoredFile> {
    return this.readFile(id, visibleMessages(staff));
  }

  /** Reads a file of one of these messages. */
  async readFile(id: string, messages: Prisma.MessageWhereInput): Promise<StoredFile> {
    const attachment = await this.prisma.attachment.findFirst({
      where: { id, message: messages },
    });
    if (attachment === null) throw new NotFoundException('Attachment not found');
    return {
      data: await this.storage.read(attachment.storagePath),
      contentType: attachment.contentType,
    };
  }

  /** Someone is waiting for these. On Vercel nothing else may be left to pick them up. */
  private wakeFor(queued: Queued): void {
    if ([...queued.values()].includes(null)) this.worker.kick();
  }

  private async findDuplicate(message: CreateMessage): Promise<MessageReceipt | null> {
    if (message.externalId === undefined) return null;
    const row = await this.prisma.message.findFirst({
      where: { channel: message.channel, externalId: message.externalId },
    });
    return row === null ? null : { id: row.id, status: row.status, duplicate: true };
  }
}

function shorten(text: string): string {
  return text.length <= PREVIEW_LENGTH ? text : `${text.slice(0, PREVIEW_LENGTH).trimEnd()}…`;
}

async function enqueue(tx: Prisma.TransactionClient, messageId: string): Promise<void> {
  const earlier = await tx.job.count({
    where: { payload: { path: ['messageId'], equals: messageId } },
  });
  // While the AI has no allowance left, a new message joins the ones that wait for it.
  const pausedUntil = await aiPausedUntil(tx);
  await tx.job.create({
    data: {
      ...(pausedUntil === null ? {} : { runAfter: pausedUntil, lastError: AI_LIMIT }),
      type: 'PROCESS_MESSAGE',
      payload: { messageId },
      dedupeKey: `PROCESS_MESSAGE:${messageId}:${String(earlier + 1)}`,
    },
  });
}

/** A message nobody has read belongs to no department yet, so choosing one leaves it out. */
function withDraftFor(department: Department | undefined): Prisma.MessageWhereInput {
  return department === undefined ? {} : { drafts: { some: { department } } };
}

/** Searches what staff can see: the message, its files, the sender, and their own drafts. */
function matching(staff: StaffView, q: string): Prisma.MessageWhereInput {
  const contains = { contains: q, mode: 'insensitive' } as const;
  const plotCode = normalizePlotCode(q);
  const draft: Prisma.DraftWhereInput[] = [{ summary: contains }];
  if (plotCode !== null) draft.push({ payload: { path: ['plotCode'], equals: plotCode } });
  return {
    OR: [
      { body: contains },
      { senderName: contains },
      { senderEmail: contains },
      { senderPhone: { contains: normalizePkPhone(q) ?? q } },
      { attachments: { some: { extractedText: contains } } },
      { drafts: { some: { ...visibleDrafts(staff), OR: draft } } },
    ],
  };
}

function checkFiles(uploads: readonly Buffer[]): CheckedFile[] {
  const total = uploads.reduce((sum, { length }) => sum + length, 0);
  if (total > UPLOAD_LIMITS.maxTotalBytes) {
    throw new PayloadTooLargeException('The files are larger than 4 MB together');
  }
  const files = new Map<string, CheckedFile>();
  for (const data of uploads) {
    const type = detectFileType(data);
    if (type === null) {
      throw new UnsupportedMediaTypeException(
        'Only JPEG, PNG and WebP images and OGG, MP3, M4A, WAV and WebM audio are accepted',
      );
    }
    if (type.kind === 'IMAGE' && data.length > UPLOAD_LIMITS.maxImageBytes) {
      throw new PayloadTooLargeException('An image can be at most 2.9 MB');
    }
    // The same file attached twice is kept once.
    const sha256 = createHash('sha256').update(data).digest('hex');
    files.set(sha256, { data, type, sha256 });
  }
  return [...files.values()];
}

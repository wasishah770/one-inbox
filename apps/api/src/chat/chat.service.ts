import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  RECORD_PAYLOAD_SCHEMAS,
  recordReference,
  type ChatItem,
  type ChatMessage,
  type ChatState,
  type ChatView,
} from '@one-inbox/shared';
import { standardQuestions } from '../agent/draft-checks.js';
import { auditSender } from '../audit/audit.js';
import { createToken, hashToken } from '../auth/tokens.js';
import { PrismaService } from '../database/prisma.service.js';
import { checkFiles, UploadStore } from '../files/uploads.js';
import type { Draft, Message, Prisma } from '../generated/prisma/client.js';
import { InboxService } from '../inbox/inbox.service.js';
import { JobWorker } from '../jobs/job-worker.service.js';
import { findQueued } from '../jobs/open-jobs.js';
import { AnswersService } from '../review/answers.service.js';

/** Anyone can write here, so these limits protect the inbox and the allowance of the AI. */
export const CHAT_LIMITS = { perConversation: 20, total: 60 } as const;
const LIMIT_PERIOD_MS = 24 * 60 * 60 * 1000;
const LONGEST_CHAT = 100;
/** A run that is older than this belongs to a process that died. */
const LONGEST_RUN_MS = 3 * 60 * 1000;

/**
 * Conversations with senders on our own page. What leaves this service is written for outsiders:
 * their own words, fixed questions, and the numbers of approved records.
 */
@Injectable()
export class ChatService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly inbox: InboxService,
    private readonly uploads: UploadStore,
    private readonly answers: AnswersService,
    private readonly worker: JobWorker,
  ) {}

  async read(token: string | null): Promise<ChatView> {
    if (token === null) return { senderName: null, items: [], takesAnswer: false };
    const files = { orderBy: { createdAt: 'asc' }, select: { id: true, kind: true } } as const;
    const newestFirst = await this.prisma.message.findMany({
      where: { chatHash: hashToken(token) },
      orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
      take: LONGEST_CHAT,
      include: {
        attachments: { ...files, where: { replyId: null } },
        drafts: { orderBy: { id: 'asc' }, include: { record: true } },
        // Not the answers that staff added after a phone call.
        replies: {
          where: { addedById: null },
          orderBy: { createdAt: 'asc' },
          include: { attachments: files },
        },
        agentRuns: {
          where: { status: 'RUNNING', startedAt: { gt: new Date(Date.now() - LONGEST_RUN_MS) } },
          select: { id: true },
        },
      },
    });
    const rows = newestFirst.reverse();
    const queued = await findQueued(
      this.prisma,
      rows.map(({ id }) => id),
    );
    // On Vercel nothing else may be left to pick them up.
    if ([...queued.values()].includes(null)) this.worker.kick();

    const items = rows.map((row): ChatItem => {
      const questions = questionsFor(row.drafts);
      const reading =
        row.status === 'PROCESSING' || row.agentRuns.length > 0 || queued.get(row.id) === null;
      const state = stateOf(row, reading, questions, row.replies.at(-1)?.questions);
      return {
        id: row.id,
        body: row.body,
        sentAt: row.receivedAt.toISOString(),
        files: row.attachments,
        answers: row.replies.map((reply) => ({
          id: reply.id,
          questions: reply.questions,
          body: reply.body,
          sentAt: reply.createdAt.toISOString(),
          files: reply.attachments,
        })),
        state,
        questions: state === 'ASKING' ? questions : [],
        references: row.drafts.flatMap(({ record }) =>
          record === null || record.status === 'CANCELLED'
            ? []
            : [recordReference(record.department, record.serial)],
        ),
      };
    });
    return {
      senderName: rows.at(-1)?.senderName ?? null,
      items,
      takesAnswer: questionsFor(rows.at(-1)?.drafts ?? []).length > 0,
    };
  }

  /** Returns the token of the conversation, which is a new one for a first message. */
  async send(
    token: string | null,
    { body, senderName, senderPhone }: ChatMessage,
    uploads: readonly Buffer[],
  ): Promise<string> {
    const last =
      token === null
        ? null
        : await this.prisma.message.findFirst({
            where: { chatHash: hashToken(token) },
            orderBy: [{ receivedAt: 'desc' }, { id: 'desc' }],
          });
    // A token we do not know is never used, so nobody can choose the token of someone else.
    const known = token === null || last === null ? null : { token, last };
    if (known === null && (senderName === undefined || senderPhone === undefined)) {
      throw new BadRequestException('Please tell us your name and mobile number');
    }
    const current = known?.token ?? createToken();
    const chatHash = hashToken(current);
    await this.checkLimits(chatHash);

    if (known !== null && (await this.answer(known.last, body, uploads))) return current;
    await this.inbox.receive(
      { chatHash },
      {
        channel: 'WEB',
        externalId: undefined,
        senderName: known === null ? senderName : (known.last.senderName ?? undefined),
        senderPhone: known === null ? senderPhone : (known.last.senderPhone ?? undefined),
        senderEmail: undefined,
        body,
      },
      uploads,
    );
    return current;
  }

  readFile(token: string | null, id: string): Promise<{ data: Buffer; contentType: string }> {
    if (token === null) throw new NotFoundException('Attachment not found');
    return this.inbox.readFile(id, { chatHash: hashToken(token) });
  }

  /** Returns false if the message has no open question, so that this is a new message. */
  private async answer(
    { id: messageId }: Message,
    body: string | undefined,
    uploads: readonly Buffer[],
  ): Promise<boolean> {
    const open = { messageId, status: 'NEEDS_INFO' } as const;
    if ((await this.prisma.draft.count({ where: open })) === 0) return false;

    const known = await this.prisma.attachment.findMany({ where: { messageId } });
    const files = checkFiles(uploads).filter(
      ({ sha256 }) => !known.some((file) => file.sha256 === sha256),
    );
    if (body === undefined && files.length === 0) {
      throw new BadRequestException(
        uploads.length > 0 ? 'We already have this file' : 'Please write or record your answer',
      );
    }
    const [first, ...others] = await this.uploads.store(files, (attachments) =>
      this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM messages WHERE id = ${messageId}::uuid FOR UPDATE`;
        const drafts = await tx.draft.findMany({ where: open, orderBy: { id: 'asc' } });
        if (drafts.length === 0) {
          throw new ConflictException('Our office has just finished this. Please send it again.');
        }
        await tx.messageReply.create({
          data: {
            message: { connect: { id: messageId } },
            body: body ?? null,
            questions: questionsFor(drafts),
            attachments: { create: attachments.map((file) => ({ ...file, messageId })) },
          },
        });
        await auditSender(tx, 'chat.answered', { type: 'message', id: messageId });
        return drafts;
      }),
    );
    // Whatever comes out, the answer is stored and staff see it.
    if (first !== undefined) await this.answers.fillIn([first, ...others], { mayChangeType: true });
    return true;
  }

  private async checkLimits(chatHash: string): Promise<void> {
    const since = { gt: new Date(Date.now() - LIMIT_PERIOD_MS) };
    const count = async (hash: Prisma.StringNullableFilter) => {
      const [messages, answers] = await Promise.all([
        this.prisma.message.count({ where: { chatHash: hash, createdAt: since } }),
        this.prisma.messageReply.count({
          where: { addedById: null, message: { chatHash: hash }, createdAt: since },
        }),
      ]);
      return messages + answers;
    };
    const [own, all] = await Promise.all([count({ equals: chatHash }), count({ not: null })]);
    if (own >= CHAT_LIMITS.perConversation || all >= CHAT_LIMITS.total) {
      throw new HttpException(
        'We cannot take more messages here today. Please try again tomorrow.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}

function stateOf(
  { status }: Message,
  reading: boolean,
  questions: readonly string[],
  asked: readonly string[] | undefined,
): ChatState {
  if (reading) return 'READING';
  if (status === 'COMPLETED') return 'CLOSED';
  // The same question again would not help. Staff have the answer and take over.
  const again = questions.join('\n') === asked?.join('\n');
  return questions.length > 0 && !again ? 'ASKING' : 'RECEIVED';
}

/** Never the stored wording of a draft, which may name people or plots from the register. */
function questionsFor(drafts: readonly Draft[]): string[] {
  const questions = drafts
    .filter(({ status }) => status === 'NEEDS_INFO')
    .flatMap(({ recordType, payload }) =>
      standardQuestions(recordType, RECORD_PAYLOAD_SCHEMAS[recordType].parse(payload)),
    );
  return [...new Set(questions)];
}

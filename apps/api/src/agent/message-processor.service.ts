import { Injectable, Logger } from '@nestjs/common';
import { RECORD_PAYLOAD_SCHEMAS, type Proposal } from '@one-inbox/shared';
import { PrismaService } from '../database/prisma.service.js';
import type { Attachment, Draft, Message, Prisma } from '../generated/prisma/client.js';
import { LookupService } from '../lookup/lookup.service.js';
import { AiLimitError } from './ai-limit.js';
import { AttachmentReader } from './attachment-reader.service.js';
import { AgentService, RunLog, type AgentInput } from './agent.service.js';
import {
  checkProposal,
  INSTRUCTIONS_WARNING,
  MESSAGE_WARNINGS,
  standardQuestions,
  TOO_LONG_WARNING,
  UNREADABLE_WARNING,
  type CheckedDraft,
} from './draft-checks.js';

const MAX_TEXT_LENGTH = 6_000;
/** Of these, answers take at most this many, so that some of the first message always remains. */
const MAX_ANSWERS_LENGTH = 5_000;

/**
 * - failed: worth trying again, for example because the AI service was unavailable
 * - limited: the allowance of the AI service is used up, so only waiting helps
 * - unprocessable: trying again cannot help
 * - skipped: already processed, or being processed elsewhere
 */
export type ProcessResult = 'processed' | 'failed' | 'limited' | 'unprocessable' | 'skipped';

/** What an answer of the sender changes. */
export interface ReadAnswer {
  readonly changes: readonly { readonly draft: Draft; readonly change: CheckedDraft }[];
  /** Further requests that only became clear with the answer. */
  readonly added: readonly CheckedDraft[];
}

class UnprocessableMessageError extends Error {}

/** Runs the agent on a stored message and saves its proposals as drafts for staff to review. */
@Injectable()
export class MessageProcessor {
  private readonly logger = new Logger(MessageProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly agent: AgentService,
    private readonly lookup: LookupService,
    private readonly attachments: AttachmentReader,
  ) {}

  /**
   * On the last attempt an attachment that cannot be read no longer stops the rest of the
   * message: staff get the drafts with a warning to look at the file themselves.
   */
  async process(
    messageId: string,
    { isLastAttempt = true }: { isLastAttempt?: boolean } = {},
  ): Promise<ProcessResult> {
    // Claiming with a conditional update means two workers can never process the same message.
    const claimed = await this.prisma.message.updateMany({
      where: { id: messageId, status: { in: ['RECEIVED', 'FAILED'] } },
      data: { status: 'PROCESSING' },
    });
    if (claimed.count === 0) return 'skipped';

    const log = new RunLog();
    const run = await this.prisma.agentRun.create({ data: { messageId, model: '' } });
    try {
      const unreadable = await this.attachments.readAll(messageId);
      if (unreadable > 0 && !isLastAttempt) throw new Error('An attachment could not be read');

      const message = await this.prisma.message.findUniqueOrThrow({
        where: { id: messageId },
        include: { attachments: { orderBy: { createdAt: 'asc' } } },
      });
      const fullText = describeContent(message);
      if (fullText === '') {
        if (unreadable > 0) throw new Error('No attachment could be read');
        throw new UnprocessableMessageError('The message has no text or speech to process');
      }

      const input = toAgentInput(message, fullText);
      const output = await this.agent.run(input, log);

      const drafts: CheckedDraft[] = [];
      for (const record of output.records) {
        const draft = await this.check(record, output.input, message);
        if (output.ordersFound) {
          draft.warnings.unshift(INSTRUCTIONS_WARNING);
        }
        if (fullText.length > MAX_TEXT_LENGTH) {
          draft.warnings.push(TOO_LONG_WARNING);
        }
        if (unreadable > 0) {
          draft.warnings.push(UNREADABLE_WARNING);
        }
        drafts.push(draft);
      }
      await this.saveDrafts(messageId, run.id, drafts, log);
      return 'processed';
    } catch (error) {
      this.logger.error(
        `Processing message ${messageId} failed`,
        error instanceof Error ? error.stack : undefined,
      );
      await this.saveFailure(messageId, run.id, error, log);
      if (error instanceof AiLimitError) return 'limited';
      return error instanceof UnprocessableMessageError ? 'unprocessable' : 'failed';
    }
  }

  /**
   * Reads the stored answers of the sender together with the original message, and fills in the
   * empty details of these drafts, which belong to one message. Returns null when the AI is
   * unavailable or finds nothing that fits, and 'limited' when its allowance is used up.
   *
   * After "Salam", the answer says for the first time what it is about. With mayChangeType, a
   * draft that nobody has changed yet then becomes the right type, in the right department.
   */
  async readAnswer(
    drafts: readonly [Draft, ...Draft[]],
    { mayChangeType = false }: { mayChangeType?: boolean } = {},
  ): Promise<ReadAnswer | 'limited' | null> {
    const { messageId } = drafts[0];
    const log = new RunLog();
    const run = await this.prisma.agentRun.create({ data: { messageId, model: '' } });
    try {
      await this.attachments.readAll(messageId);
      const files = { orderBy: { createdAt: 'asc' } } as const;
      const message = await this.prisma.message.findUniqueOrThrow({
        where: { id: messageId },
        include: {
          attachments: { ...files, where: { replyId: null } },
          replies: { orderBy: { createdAt: 'asc' }, include: { attachments: files } },
        },
      });
      const latest = message.replies.at(-1);
      if (latest === undefined || describeContent(latest) === '') {
        throw new Error('The answer holds nothing that could be read');
      }
      // The answers come last and are never cut off by a long message.
      const answers = message.replies
        .map(
          (reply) =>
            `\n\n[We asked]\n${reply.questions.join('\n')}\n\n[Sender's later answer]\n${describeContent(reply)}`,
        )
        .join('')
        .slice(-MAX_ANSWERS_LENGTH);
      const original = describeContent(message).slice(0, MAX_TEXT_LENGTH - answers.length);
      const input = toAgentInput(message, original + answers);
      const output = await this.agent.run(input, log);

      const changes: { draft: Draft; change: CheckedDraft }[] = [];
      const left = [...output.records];
      for (const draft of drafts) {
        const current = RECORD_PAYLOAD_SCHEMAS[draft.recordType].parse(draft.payload);
        const proposal = closestProposal(left, draft.recordType, current);
        if (proposal === null) continue;
        left.splice(left.indexOf(proposal), 1);
        const filled = {
          ...proposal,
          payload: fillEmpty(current, proposal.payload),
          // Staff may have reworded the summary of a draft they changed.
          summary: draft.version === 1 ? proposal.summary : draft.summary,
        } as Proposal;
        changes.push({ draft, change: await this.check(filled, output.input, message) });
      }
      const added: CheckedDraft[] = [];
      const [draft, ...otherDrafts] = drafts;
      const unchanged = otherDrafts.length === 0 && draft.version === 1;
      if (mayChangeType && changes.length === 0 && unchanged) {
        const [change, ...rest] = await Promise.all(
          left.map((record) => this.check(record, output.input, message)),
        );
        if (change !== undefined) changes.push({ draft, change });
        added.push(...rest);
      }
      await this.prisma.agentRun.update({
        where: { id: run.id },
        data: { ...runDetails(log), status: 'SUCCEEDED' },
      });
      if (changes.length === 0) return null;
      const about = drafts[0].warnings.filter((warning) => MESSAGE_WARNINGS.has(warning));
      if (output.ordersFound) about.unshift(INSTRUCTIONS_WARNING);
      const withWarnings = (change: CheckedDraft): CheckedDraft => ({
        ...change,
        warnings: [...new Set([...about, ...change.warnings])],
      });
      return {
        changes: changes.map(({ draft, change }) => ({ draft, change: withWarnings(change) })),
        added: added.map(withWarnings),
      };
    } catch (error) {
      this.logger.error(
        `Reading an answer to message ${messageId} failed`,
        error instanceof Error ? error.stack : undefined,
      );
      await this.prisma.agentRun.update({
        where: { id: run.id },
        data: { ...runDetails(log), status: 'FAILED', error: describeError(error) },
      });
      return error instanceof AiLimitError ? 'limited' : null;
    }
  }

  private async check(
    proposal: Proposal,
    input: AgentInput,
    { chatHash }: Message,
  ): Promise<CheckedDraft> {
    const draft = await checkProposal(proposal, input, this.lookup);
    if (chatHash === null) return draft;
    // Staff see the same questions that the sender is asked.
    return { ...draft, openQuestions: standardQuestions(draft.recordType, draft.payload) };
  }

  private async saveDrafts(
    messageId: string,
    runId: string,
    drafts: readonly CheckedDraft[],
    log: RunLog,
  ): Promise<void> {
    const needsInfo = drafts.some(({ openQuestions }) => openQuestions.length > 0);
    await this.prisma.$transaction([
      this.prisma.draft.createMany({
        data: drafts.map((draft) => ({
          ...draft,
          messageId,
          agentRunId: runId,
          status: draft.openQuestions.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW',
        })),
      }),
      this.prisma.agentRun.update({
        where: { id: runId },
        data: { ...runDetails(log), status: 'SUCCEEDED' },
      }),
      this.prisma.message.update({
        where: { id: messageId },
        data: { status: needsInfo ? 'NEEDS_INFO' : 'AWAITING_REVIEW' },
      }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'AGENT',
          actorId: runId,
          action: 'drafts.proposed',
          entityType: 'message',
          entityId: messageId,
          data: { recordTypes: drafts.map(({ recordType }) => recordType) },
        },
      }),
    ]);
  }

  private async saveFailure(
    messageId: string,
    runId: string,
    error: unknown,
    log: RunLog,
  ): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.agentRun.update({
        where: { id: runId },
        data: { ...runDetails(log), status: 'FAILED', error: describeError(error) },
      }),
      this.prisma.message.update({ where: { id: messageId }, data: { status: 'FAILED' } }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'SYSTEM',
          action:
            error instanceof AiLimitError
              ? 'message.ai_limit_reached'
              : 'message.processing_failed',
          entityType: 'message',
          entityId: messageId,
          data: { agentRunId: runId },
        },
      }),
    ]);
  }
}

function describeError(error: unknown): string {
  return (error instanceof Error ? error.message : 'Unknown error').slice(0, 2_000);
}

/** The proposal of the same type that agrees most with the draft; a message can hold several. */
function closestProposal(
  proposals: readonly Proposal[],
  recordType: Proposal['recordType'],
  current: Proposal['payload'],
): Proposal | null {
  const known = Object.entries(current).filter(([, value]) => !isEmpty(value));
  const agreement = ({ payload }: Proposal) => {
    const values = payload as Readonly<Record<string, unknown>>;
    return known.filter(([field, value]) => JSON.stringify(values[field]) === JSON.stringify(value))
      .length;
  };
  return (
    proposals
      .filter((proposal) => proposal.recordType === recordType)
      .sort((a, b) => agreement(b) - agreement(a))[0] ?? null
  );
}

function fillEmpty(current: Proposal['payload'], found: Proposal['payload']): Proposal['payload'] {
  const values = found as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    Object.entries(current).map(([field, value]) => [
      field,
      isEmpty(value) ? (values[field] ?? value) : (value as unknown),
    ]),
  ) as Proposal['payload'];
}

function isEmpty(value: unknown): boolean {
  return value === null || (Array.isArray(value) && value.length === 0);
}

/** The text plus everything read from the attachments, labelled by where it came from. */
function describeContent(
  message: Pick<Message, 'body'> & { readonly attachments: readonly Attachment[] },
): string {
  const parts = message.attachments
    .filter((item) => item.extractedText !== null && item.extractedText !== '')
    .map((item) => {
      const source = item.kind === 'VOICE' ? 'Voice note transcript' : 'Text in attached image';
      return `[${source}]\n${item.extractedText ?? ''}`;
    });
  return [message.body?.trim() ?? '', ...parts].filter((part) => part !== '').join('\n\n');
}

function toAgentInput(message: Message, text: string): AgentInput {
  return {
    channel: message.channel,
    senderName: message.senderName,
    senderPhone: message.senderPhone,
    text: text.slice(0, MAX_TEXT_LENGTH),
    today: pakistanDate(message.receivedAt),
  };
}

/** Calendar date in Pakistan (UTC+5, no daylight saving) as YYYY-MM-DD. */
export function pakistanDate(instant: Date): string {
  return new Date(instant.getTime() + 5 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function runDetails(log: RunLog) {
  return {
    model: [...new Set(log.usage.map(({ model }) => model))].join(', ').slice(0, 100),
    // Lookup steps are plain JSON: tool results are serialisable by construction.
    trace: log.lookups as unknown as Prisma.InputJsonValue,
    inputTokens: log.usage.reduce((sum, { inputTokens }) => sum + inputTokens, 0),
    outputTokens: log.usage.reduce((sum, { outputTokens }) => sum + outputTokens, 0),
    finishedAt: new Date(),
  };
}

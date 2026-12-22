import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import type { Attachment, Message, Prisma } from '../generated/prisma/client.js';
import { LookupService } from '../lookup/lookup.service.js';
import { AttachmentReader } from './attachment-reader.service.js';
import { AgentService, RunLog, type AgentInput } from './agent.service.js';
import { checkProposal, type CheckedDraft } from './draft-checks.js';

const MAX_TEXT_LENGTH = 6_000;

/**
 * - failed: worth trying again, for example because the AI service was unavailable
 * - unprocessable: trying again cannot help
 * - skipped: already processed, or being processed elsewhere
 */
export type ProcessResult = 'processed' | 'failed' | 'unprocessable' | 'skipped';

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
        const draft = await checkProposal(record, input, this.lookup);
        if (output.containsInstructionsToSystem) {
          draft.warnings.unshift(
            'This message tries to give instructions to the system. They were ignored.',
          );
        }
        if (fullText.length > MAX_TEXT_LENGTH) {
          draft.warnings.push('The message was too long; only the first part was read.');
        }
        if (unreadable > 0) {
          draft.warnings.push('An attachment could not be read. Please open it and check.');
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
      return error instanceof UnprocessableMessageError ? 'unprocessable' : 'failed';
    }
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
    const reason = error instanceof Error ? error.message : 'Unknown error';
    await this.prisma.$transaction([
      this.prisma.agentRun.update({
        where: { id: runId },
        data: { ...runDetails(log), status: 'FAILED', error: reason.slice(0, 2_000) },
      }),
      this.prisma.message.update({ where: { id: messageId }, data: { status: 'FAILED' } }),
      this.prisma.auditLog.create({
        data: {
          actorType: 'SYSTEM',
          action: 'message.processing_failed',
          entityType: 'message',
          entityId: messageId,
          data: { agentRunId: runId },
        },
      }),
    ]);
  }
}

/** The text plus everything read from the attachments, labelled by where it came from. */
function describeContent(message: Message & { attachments: Attachment[] }): string {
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

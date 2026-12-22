import { Injectable } from '@nestjs/common';
import type { CheckedDraft } from '../agent/draft-checks.js';
import { MessageProcessor } from '../agent/message-processor.service.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Draft } from '../generated/prisma/client.js';
import { updateMessageStatus } from './message-status.js';

/**
 * - filled: the drafts have the details of the answer
 * - outdated: staff changed or decided every draft in the meantime
 * - limited: the allowance of the AI service is used up
 * - unread: the AI is unavailable, or the answer holds nothing that fits
 */
export type AnswerResult =
  | { readonly result: 'filled'; readonly stillMissing: number }
  | { readonly result: 'outdated' | 'limited' | 'unread' };

/** Puts stored answers of senders into drafts. A draft stays a draft: only staff approve it. */
@Injectable()
export class AnswersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: MessageProcessor,
  ) {}

  /** All drafts belong to one message, whose latest answer is already stored. */
  async fillIn(
    drafts: readonly [Draft, ...Draft[]],
    options?: { mayChangeType?: boolean },
  ): Promise<AnswerResult> {
    const answer = await this.processor.readAnswer(drafts, options);
    if (answer === null) return { result: 'unread' };
    if (answer === 'limited') return { result: 'limited' };

    const { messageId } = drafts[0];
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM messages WHERE id = ${messageId}::uuid FOR UPDATE`;
      const filled: CheckedDraft[] = [];
      for (const { draft, change } of answer.changes) {
        // Every change and decision raises the version, so this never overwrites one.
        const { count } = await tx.draft.updateMany({
          where: { id: draft.id, version: draft.version },
          data: { ...change, status: statusOf(change), version: { increment: 1 } },
        });
        if (count === 0) continue;
        filled.push(change);
        await tx.auditLog.create({
          data: {
            actorType: 'AGENT',
            action: 'draft.answer_filled',
            entityType: 'draft',
            entityId: draft.id,
            data: {
              before: { recordType: draft.recordType, payload: draft.payload },
              after: { recordType: change.recordType, payload: change.payload },
            },
          },
        });
      }
      if (filled.length === 0) return { result: 'outdated' };
      if (answer.added.length > 0) {
        await tx.draft.createMany({
          data: answer.added.map((draft) => ({ ...draft, messageId, status: statusOf(draft) })),
        });
      }
      await updateMessageStatus(tx, messageId);
      const stillMissing = filled.reduce((sum, { openQuestions }) => sum + openQuestions.length, 0);
      return { result: 'filled', stillMissing };
    });
  }
}

function statusOf({ openQuestions }: CheckedDraft): 'NEEDS_INFO' | 'PENDING_REVIEW' {
  return openQuestions.length > 0 ? 'NEEDS_INFO' : 'PENDING_REVIEW';
}

import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { z } from 'zod';
import { MessageProcessor } from '../agent/message-processor.service.js';
import { PrismaService } from '../database/prisma.service.js';
import { BackgroundTime } from './background-time.js';
import { AI_LIMIT } from './open-jobs.js';

const STALE_AFTER = '15 minutes';
const RETRY_DELAYS_MS = [30_000, 120_000];
const DATABASE_RETRY_MS = 30_000;
/**
 * How long to wait when the allowance of the AI service is used up. Groq gives requests back one by
 * one, about four an hour on the free plan. One message needs several, so asking sooner would only
 * use them up again.
 */
const AI_LIMIT_PAUSE_MS = 60 * 60 * 1000;
/** Reading a message must not start when less time than this is left. */
const TIME_FOR_ONE_JOB_MS = 100_000;

const PayloadSchema = z.object({ messageId: z.uuid() });

interface ClaimedJob {
  readonly id: string;
  readonly payload: unknown;
  readonly attempts: number;
  readonly maxAttempts: number;
}

/**
 * Runs queued jobs one at a time, which also suits Groq's per-minute limits. Jobs live in the
 * database, so nothing is lost if the process stops: another run picks them up. On Vercel, where
 * time is limited, that is the next time somebody opens the inbox, or the daily job.
 */
@Injectable()
export class JobWorker implements OnApplicationShutdown {
  private readonly logger = new Logger(JobWorker.name);
  private running: Promise<void> | undefined;
  private requested = false;
  private stopped = false;
  private timer: NodeJS.Timeout | undefined;
  /** Ends the wait of a timer that is no longer needed. */
  private endWait: (() => void) | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly processor: MessageProcessor,
    private readonly time: BackgroundTime,
  ) {}

  /** Starts working through due jobs in the background. Safe to call at any time. */
  kick(): void {
    this.requested = true;
    if (this.stopped) return;
    this.running ??= this.run();
    this.time.keepAlive(this.running);
  }

  /** Resolves when no due job is left. */
  async whenIdle(): Promise<void> {
    while (this.running !== undefined) await this.running;
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    this.cancelTimer();
    await this.running;
  }

  private async run(): Promise<void> {
    // Yield first, so that `running` is assigned before this function can clear it.
    await Promise.resolve();
    while (this.requested && !this.stopped) {
      this.requested = false;
      try {
        await this.giveUpOnAbandonedJobs();
        while (await this.runNextJob());
        await this.scheduleNextRun();
      } catch (error) {
        this.logger.error('Job run failed', error instanceof Error ? error.stack : undefined);
        this.wakeIn(DATABASE_RETRY_MS);
      }
    }
    this.running = undefined;
  }

  /** Returns false when no job is due, the time is up, or the app is shutting down. */
  private async runNextJob(): Promise<boolean> {
    if (this.stopped || this.time.left() < TIME_FOR_ONE_JOB_MS) return false;
    // SKIP LOCKED lets several workers claim jobs without ever taking the same one. A job that
    // has been running for too long belongs to a process that died, so it is claimed again.
    const [job] = await this.prisma.$queryRaw<ClaimedJob[]>`
      UPDATE jobs
         SET status = 'RUNNING', attempts = attempts + 1, locked_at = now(), updated_at = now()
       WHERE id = (
         SELECT id FROM jobs
          WHERE (status = 'PENDING' AND run_after <= now())
             OR (status = 'RUNNING' AND attempts < max_attempts
                 AND locked_at < now() - ${STALE_AFTER}::interval)
          ORDER BY run_after, created_at
          LIMIT 1
          FOR UPDATE SKIP LOCKED)
      RETURNING id, payload, attempts, max_attempts AS "maxAttempts"`;
    if (job === undefined) return false;

    const { messageId } = PayloadSchema.parse(job.payload);
    if (job.attempts > 1) await this.releaseMessage(messageId, 'RECEIVED');

    const isLastAttempt = job.attempts >= job.maxAttempts;
    const result = await this.processor.process(messageId, { isLastAttempt });

    if (result === 'limited') {
      await this.pause(job, messageId);
      return true;
    }
    if (result === 'failed' && !isLastAttempt) {
      const delay = RETRY_DELAYS_MS[job.attempts - 1] ?? RETRY_DELAYS_MS.at(-1) ?? 0;
      await this.prisma.$transaction([
        this.prisma.job.update({
          where: { id: job.id },
          data: {
            status: 'PENDING',
            lockedAt: null,
            lastError: null,
            runAfter: new Date(Date.now() + delay),
          },
        }),
        this.notFailedYet(messageId),
      ]);
      return true;
    }
    const failed = result === 'failed' || result === 'unprocessable';
    await this.prisma.job.update({
      where: { id: job.id },
      data: { status: failed ? 'FAILED' : 'SUCCEEDED', lockedAt: null },
    });
    return true;
  }

  /** Lets every waiting message wait until the AI service has some allowance again. */
  private async pause(job: ClaimedJob, messageId: string): Promise<void> {
    const later = { lastError: AI_LIMIT, runAfter: new Date(Date.now() + AI_LIMIT_PAUSE_MS) };
    this.logger.warn('The allowance of the AI service is used up; reading goes on in an hour');
    await this.prisma.$transaction([
      this.prisma.job.update({
        where: { id: job.id },
        // The message is not to blame, so this does not count as an attempt.
        data: { ...later, status: 'PENDING', lockedAt: null, attempts: job.attempts - 1 },
      }),
      this.prisma.job.updateMany({
        where: { status: 'PENDING', runAfter: { lt: later.runAfter } },
        data: later,
      }),
      this.notFailedYet(messageId),
    ]);
  }

  /** The message will be tried again, so staff should not see it as failed. */
  private notFailedYet(messageId: string) {
    return this.prisma.message.updateMany({
      where: { id: messageId, status: 'FAILED' },
      data: { status: 'RECEIVED' },
    });
  }

  /** Jobs whose process died during the last allowed attempt. */
  private async giveUpOnAbandonedJobs(): Promise<void> {
    const jobs = await this.prisma.$queryRaw<{ payload: unknown }[]>`
      UPDATE jobs
         SET status = 'FAILED', locked_at = NULL, updated_at = now(),
             last_error = 'The process stopped while working on this job'
       WHERE status = 'RUNNING' AND attempts >= max_attempts
         AND locked_at < now() - ${STALE_AFTER}::interval
      RETURNING payload`;
    for (const { payload } of jobs) {
      await this.releaseMessage(PayloadSchema.parse(payload).messageId, 'FAILED');
    }
  }

  /** Frees a message left in PROCESSING by a process that died. */
  private async releaseMessage(messageId: string, status: 'RECEIVED' | 'FAILED'): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.agentRun.updateMany({
        where: { messageId, status: 'RUNNING' },
        data: { status: 'FAILED', error: 'The process stopped', finishedAt: new Date() },
      }),
      this.prisma.message.updateMany({
        where: { id: messageId, status: 'PROCESSING' },
        data: { status },
      }),
    ]);
  }

  private async scheduleNextRun(): Promise<void> {
    // Running jobs count too: if their process has died, nobody else may come to pick them up.
    const [next] = await this.prisma.$queryRaw<{ dueAt: Date | null }[]>`
      SELECT min(CASE WHEN status = 'PENDING' THEN run_after
                      ELSE locked_at + ${STALE_AFTER}::interval END) AS "dueAt"
        FROM jobs
       WHERE status IN ('PENDING', 'RUNNING')`;
    const dueAt = next?.dueAt ?? null;
    if (dueAt !== null) this.wakeIn(Math.max(dueAt.getTime() - Date.now(), 0) + 500);
  }

  private wakeIn(delayMs: number): void {
    this.cancelTimer();
    if (this.stopped || this.time.left() - delayMs < TIME_FOR_ONE_JOB_MS) return;
    this.time.keepAlive(
      new Promise<void>((resolve) => {
        this.endWait = resolve;
        this.timer = setTimeout(() => {
          this.kick();
          resolve();
        }, delayMs);
      }),
    );
  }

  private cancelTimer(): void {
    clearTimeout(this.timer);
    this.endWait?.();
  }
}

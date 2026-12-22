// Measures how accurate the agent is: pnpm eval
//
// Every test message goes through the real app with the real AI models, and the drafts are compared
// with the right answers. The free Groq plan allows 100 requests a day, so finished messages are
// kept in .data: when the allowance runs out, the same command continues later. A changed prompt,
// tool or message makes its stored answers invalid.
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, extname, resolve } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import type { INestApplicationContext } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AgentOutputSchema } from '@one-inbox/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { DRAFT_MODEL, LOOKUP_MODEL } from '../../src/agent/groq-chat-model.js';
import { MessageProcessor } from '../../src/agent/message-processor.service.js';
import { DRAFT_PROMPT, LOOKUP_PROMPT } from '../../src/agent/prompts.js';
import { AppModule } from '../../src/app.module.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { SEED_PLOTS } from '../../src/database/seed/sample-data.js';
import { FileStorage } from '../../src/files/file-storage.js';
import { LOOKUP_TOOLS } from '../../src/lookup/lookup.tools.js';
import { seedSampleData } from '../sessions.js';
import { EVAL_CASES, type EvalCase } from './cases.js';
import { writeReport, type CaseResult } from './report.js';
import type { Actual } from './score.js';

const ROOT = resolve(import.meta.dirname, '../../../..');
const STORE = resolve(ROOT, '.data/accuracy.json');
const REPORT = resolve(ROOT, 'docs/accuracy.md');
const CONTENT_TYPES: Readonly<Record<string, string>> = {
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
};

// One message uses most of the 8,000 tokens a minute of the free plan.
const MS_BETWEEN_MESSAGES = 60_000;

const StoredSchema = z.record(
  z.string(),
  z.object({
    version: z.string(),
    day: z.iso.date(),
    lookupsReplaced: z.boolean().default(false),
    drafts: z.array(z.custom<Actual>()),
  }),
);

let app: INestApplicationContext;
let prisma: PrismaService;
let stored: z.output<typeof StoredSchema> = {};
let stopped = false;
let nextStart = 0;

beforeAll(async () => {
  await seedSampleData();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .setLogger({ log: () => undefined, warn: () => undefined, error: () => undefined })
    .compile();
  app = await moduleRef.init();
  prisma = app.get(PrismaService);
  stored = await readFile(STORE, 'utf8').then(
    (text) => StoredSchema.parse(JSON.parse(text)),
    () => ({}),
  );
});

afterAll(async () => {
  const results = EVAL_CASES.flatMap((testCase): CaseResult[] => {
    const result = stored[testCase.id];
    return result?.version === versionOf(testCase) ? [{ testCase, ...result }] : [];
  });
  const report = writeReport(results);
  console.log(`\n${report}`);
  if (results.length === EVAL_CASES.length) await writeFile(REPORT, report);
  else console.log(`${String(results.length)} of ${String(EVAL_CASES.length)} messages done.`);
  await app.close();
});

describe('accuracy', () => {
  it.for(EVAL_CASES)('$id', async (testCase, { skip }) => {
    const version = versionOf(testCase);
    if (stored[testCase.id]?.version === version) return;
    if (stopped) skip('The allowance is used up');

    await wait(Math.max(0, nextStart - Date.now()));
    nextStart = Date.now() + MS_BETWEEN_MESSAGES;
    const messageId = await receive(testCase);
    await app.get(MessageProcessor).process(messageId);

    const { drafts, agentRuns, attachments } = await prisma.message.findUniqueOrThrow({
      where: { id: messageId },
      include: { drafts: true, agentRuns: true, attachments: true },
    });
    const errors = [
      ...agentRuns.map(({ error }) => error),
      ...attachments.map((a) => a.extractionError),
    ];
    const limited = errors.some((error) => /rate.?limit|\b429\b/i.test(error ?? ''));
    // The small model writes drafts only when the large one is not available.
    const replaced =
      drafts.length > 0 && !agentRuns.some(({ model }) => model.includes(DRAFT_MODEL));
    if (limited || replaced) {
      stopped = true;
      throw new Error("Groq's free allowance is used up. Run pnpm eval again later to continue.");
    }
    stored[testCase.id] = {
      version,
      day: new Date().toISOString().slice(0, 10),
      lookupsReplaced: !agentRuns.some(({ model }) => model.includes(LOOKUP_MODEL)),
      drafts: drafts.map(({ recordType, payload, openQuestions, warnings }) => ({
        recordType,
        payload: payload as Actual['payload'],
        openQuestions,
        warnings,
      })),
    };
    await mkdir(dirname(STORE), { recursive: true });
    await writeFile(STORE, JSON.stringify(stored, null, 2));
  });

  it('changed nothing official', async () => {
    expect(await prisma.departmentRecord.count()).toBe(0);
    expect(await prisma.draft.count({ where: { status: 'APPROVED' } })).toBe(0);
    expect(await prisma.plot.count({ where: { status: 'AVAILABLE' } })).toBe(
      SEED_PLOTS.filter(({ status }) => status === 'AVAILABLE').length,
    );
  });
});

async function receive({ channel, senderName, senderPhone, body, file, transcript }: EvalCase) {
  const { id } = await prisma.message.create({
    data: {
      channel,
      senderName: senderName ?? null,
      senderPhone: senderPhone ?? null,
      body: body ?? null,
      receivedAt: new Date('2026-12-22T06:00:00Z'),
    },
  });
  if (file !== undefined) {
    const data = await readFile(resolve(import.meta.dirname, 'files', file));
    const extension = extname(file);
    const contentType = CONTENT_TYPES[extension] ?? '';
    await prisma.attachment.create({
      data: {
        messageId: id,
        kind: contentType.startsWith('audio/') ? 'VOICE' : 'IMAGE',
        storagePath: await app.get(FileStorage).save(data, extension.slice(1)),
        contentType,
        sizeBytes: data.length,
        sha256: sha256(data),
      },
    });
  }
  if (transcript !== undefined) {
    await prisma.attachment.create({
      data: {
        messageId: id,
        kind: 'VOICE',
        storagePath: 'not-stored.ogg',
        contentType: 'audio/ogg',
        sizeBytes: 1,
        sha256: sha256(transcript),
        extractedText: transcript,
        extractionStatus: 'SUCCEEDED',
      },
    });
  }
  return id;
}

function versionOf(testCase: EvalCase): string {
  // A corrected right answer does not make the AI's answer invalid.
  const message = { ...testCase, expected: undefined };
  const tools = LOOKUP_TOOLS.map(({ name, description, inputSchema }) => [
    name,
    description,
    z.toJSONSchema(inputSchema),
  ]);
  const schema = z.toJSONSchema(AgentOutputSchema);
  return sha256(
    JSON.stringify([message, LOOKUP_PROMPT, DRAFT_PROMPT, tools, schema, DRAFT_MODEL]),
  ).slice(0, 16);
}

function sha256(data: string | Buffer): string {
  return createHash('sha256').update(data).digest('hex');
}

// Developer tool: runs the real agent and prints the drafts it saved.
//   pnpm agent:try sample-01-dealer-booking     a stored message, by external ID
//   pnpm agent:try "Salam, plot B-117 ..."      a new message with this text
import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { loadLocalEnvFile } from '../config/local-env-file.js';
import { PrismaService } from '../database/prisma.service.js';
import { MessageProcessor } from './message-processor.service.js';

async function run(): Promise<void> {
  const argument = process.argv.slice(2).join(' ').trim();
  if (argument === '') throw new Error('Give a sample message ID or a message text');

  loadLocalEnvFile();
  Logger.overrideLogger(['error', 'warn']);
  const app = await NestFactory.createApplicationContext(AppModule);
  try {
    const prisma = app.get(PrismaService);
    const message =
      (await prisma.message.findFirst({ where: { externalId: argument } })) ??
      (await prisma.message.create({
        data: { channel: 'WEB', body: argument, receivedAt: new Date() },
      }));

    const started = Date.now();
    const result = await app.get(MessageProcessor).process(message.id);
    const saved = await prisma.message.findUniqueOrThrow({
      where: { id: message.id },
      include: { drafts: true, agentRuns: { orderBy: { startedAt: 'desc' }, take: 1 } },
    });

    console.log(`\n${saved.body ?? ''}\n\n${result} in ${String(Date.now() - started)} ms`);
    console.log(`message status: ${saved.status}`);
    for (const { model, inputTokens, outputTokens, trace, error } of saved.agentRuns) {
      console.log(`${model}: ${String(inputTokens)} tokens in, ${String(outputTokens)} out`);
      if (error !== null) console.log(`error: ${error}`);
      for (const step of trace as { tool: string; arguments: unknown }[]) {
        console.log(`  lookup ${step.tool} ${JSON.stringify(step.arguments)}`);
      }
    }
    for (const draft of saved.drafts) {
      const { department, recordType, status, summary, payload, openQuestions, warnings } = draft;
      console.log(`\n[${department}] ${recordType} (${status})\n  ${summary}`);
      console.log(`  ${JSON.stringify(payload)}`);
      for (const question of openQuestions) console.log(`  ? ${question}`);
      for (const warning of warnings) console.log(`  ! ${warning}`);
    }
  } finally {
    await app.close();
  }
}

run().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});

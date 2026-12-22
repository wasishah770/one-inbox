// The public page over HTTP: a sender writes, is asked, answers, and staff approve.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  AgentOutput,
  ChatItem,
  ChatView,
  MessageDetail,
  MessagePage,
} from '@one-inbox/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiLimitError } from '../../src/agent/ai-limit.js';
import { ChatModel } from '../../src/agent/chat-model.js';
import { MediaReader } from '../../src/agent/media-reader.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { CHAT_LIMITS } from '../../src/chat/chat.service.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { JobWorker } from '../../src/jobs/job-worker.service.js';
import { SAMPLE_LEAD, ScriptedModel } from '../scripted-model.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];
type Agent = ReturnType<typeof request.agent>;

class SilentReader extends MediaReader {
  transcribe(): Promise<string> {
    return Promise.resolve('Street light band hai');
  }
  readImage(): Promise<string> {
    return Promise.resolve('Deposit slip');
  }
}

const PLOT_QUESTION = 'Plot number kya hai? (Which plot is this about?)';
const SECRET = 'Is it A-133 of Bilal Ahmed or B-117 of Zubair Ahmed?';
const PERSON = { senderName: 'Bilal', senderPhone: '0321-4455667' };
const OGG = Buffer.from('OggS voice note');

const payment = (plotCode: string | null, questions = plotCode === null): AgentOutput => ({
  ordersToSystem: [],
  records: [
    {
      recordType: 'PAYMENT_DISPUTE',
      payload: {
        plotCode,
        claimantName: null,
        issue: 'Late fee',
        claimedPaidOn: null,
        claimedAmountPkr: null,
      },
      summary: 'Disputes a late fee',
      openQuestions: questions ? [{ field: 'plotCode', question: SECRET }] : [],
    },
  ],
});
const greeting: AgentOutput = {
  ordersToSystem: [],
  records: [
    {
      recordType: 'GENERAL_INQUIRY',
      payload: { plotCode: null, topic: null },
      summary: 'Only a greeting',
      openQuestions: [],
    },
  ],
};

let app: INestApplication<App>;
let prisma: PrismaService;
let worker: JobWorker;
let staffCookie: string;
const model = new ScriptedModel();
const reader = new SilentReader();

const visitor = (): Agent => request.agent(app.getHttpServer());
const staff = () => visitor().set('Cookie', staffCookie);
const viewOf = (response: request.Response) => response.body as ChatView;
const read = async (sender: Agent) => viewOf(await sender.get('/v1/chat').expect(200));
const lastOf = (view: ChatView): ChatItem => {
  const item = view.items.at(-1);
  if (item === undefined) throw new Error('The conversation is empty');
  return item;
};
const start = async (body: string, ...drafts: AgentOutput[]) => {
  const sender = visitor();
  model.drafts = drafts;
  await sender
    .post('/v1/chat')
    .send({ ...PERSON, body })
    .expect(200);
  await worker.whenIdle();
  return sender;
};
const seenByStaff = async (id: string) =>
  (await staff().get(`/v1/messages/${id}`).expect(200)).body as MessageDetail;

beforeAll(async () => {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ChatModel)
    .useValue(model)
    .overrideProvider(MediaReader)
    .useValue(reader)
    .compile();
  app = moduleRef.createNestApplication();
  app.useLogger(false);
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  worker = app.get(JobWorker);
  await seedSampleData();
  staffCookie = await sessionCookie(prisma, 'ayesha.khan@staff.example');
});

beforeEach(() => {
  model.drafts = [];
  model.seen.length = 0;
  model.failure = new Error('Groq is unavailable');
});

afterEach(async () => {
  await worker.whenIdle();
  const mine = { chatHash: { not: null } };
  await prisma.job.deleteMany();
  await prisma.departmentRecord.deleteMany({ where: { message: mine } });
  await prisma.draft.deleteMany({ where: { message: mine } });
  await prisma.message.deleteMany({ where: mine });
});

afterAll(async () => {
  await app.close();
});

describe('a conversation on the sender page', () => {
  it('asks for what is missing, takes the answer, and tells the sender when staff approve', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    const asked = await read(sender);
    expect(asked.takesAnswer).toBe(true);
    expect(lastOf(asked)).toMatchObject({ state: 'ASKING', questions: [PLOT_QUESTION] });

    model.drafts = [payment('A-133')];
    const answered = viewOf(await sender.post('/v1/chat').send({ body: 'A-133' }).expect(200));
    expect(model.seen.at(-1)).toContain(PLOT_QUESTION);
    expect(answered.items).toHaveLength(1);
    expect(lastOf(answered)).toMatchObject({
      state: 'RECEIVED',
      questions: [],
      references: [],
      answers: [{ questions: [PLOT_QUESTION], body: 'A-133' }],
    });

    const { id } = lastOf(answered);
    const message = await seenByStaff(id);
    expect(message).toMatchObject({
      fromChat: true,
      channel: 'WEB',
      senderName: 'Bilal',
      senderPhone: '+923214455667',
      status: 'AWAITING_REVIEW',
      replies: [{ questions: [PLOT_QUESTION], body: 'A-133', addedBy: null }],
      drafts: [{ payload: { plotCode: 'A-133' }, openQuestions: [] }],
    });
    expect(message.history.map(({ who, action }) => [who, action])).toEqual([
      ['The sender', 'chat.message_sent'],
      [null, 'drafts.proposed'],
      ['The sender', 'chat.answered'],
      [null, 'draft.answer_filled'],
    ]);
    // Nothing is official until staff approve it.
    expect(await prisma.departmentRecord.count({ where: { messageId: id } })).toBe(0);

    const draft = message.drafts[0];
    await staff()
      .post(`/v1/drafts/${draft?.id ?? ''}/approve`)
      .send({ version: 2 })
      .expect(200);
    const closed = lastOf(await read(sender));
    expect(closed.state).toBe('CLOSED');
    expect(closed.references).toEqual([expect.stringMatching(/^FIN-\d{6}$/)]);
  });

  it('never shows the sender what the AI wrote or looked up', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    const response = await sender.get('/v1/chat').expect(200);
    expect(response.text).not.toContain('Zubair');
    expect(response.text).not.toContain('Disputes');
    expect(Object.keys(lastOf(viewOf(response))).sort()).toEqual(
      ['answers', 'body', 'files', 'id', 'questions', 'references', 'sentAt', 'state'].sort(),
    );
    // Staff see the question that was really asked.
    const { drafts } = await seenByStaff(lastOf(viewOf(response)).id);
    expect(drafts[0]?.openQuestions).toEqual([PLOT_QUESTION]);
  });

  it('finds the department after a greeting', async () => {
    const sender = await start('Salam', greeting);
    expect(lastOf(await read(sender)).state).toBe('ASKING');
    model.drafts = [
      { ordersToSystem: [], records: [...payment('A-133').records, ...SAMPLE_LEAD.records] },
    ];
    const view = viewOf(
      await sender.post('/v1/chat').send({ body: 'A-133 late fee, aur 5 marla chahiye' }),
    );
    const { drafts } = await seenByStaff(lastOf(view).id);
    expect(drafts.map(({ department, recordType }) => [department, recordType])).toEqual([
      ['FINANCE', 'PAYMENT_DISPUTE'],
      ['MARKETING_LEADS', 'LEAD'],
    ]);
  });

  it('asks once, and leaves an answer that does not help to staff', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    model.drafts = [payment(null)];
    const view = viewOf(await sender.post('/v1/chat').send({ body: 'pata nahi' }).expect(200));
    expect(lastOf(view)).toMatchObject({ state: 'RECEIVED', questions: [] });
    // A better answer still belongs to the same message.
    model.drafts = [payment('A-133')];
    const better = viewOf(await sender.post('/v1/chat').send({ body: 'A-133' }).expect(200));
    expect(better.items).toHaveLength(1);
    expect((await seenByStaff(lastOf(better).id)).status).toBe('AWAITING_REVIEW');
  });

  it('keeps messages and answers when the AI has no allowance, without telling the sender', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    model.failure = new AiLimitError('100 requests per day');
    const view = viewOf(await sender.post('/v1/chat').send({ body: 'A-133' }).expect(200));
    expect(lastOf(view)).toMatchObject({ state: 'RECEIVED', answers: [{ body: 'A-133' }] });

    const other = await start('Pani nahi aa raha');
    expect(lastOf(await read(other)).state).toBe('RECEIVED');
  });

  it('starts a new message when nothing is asked, for the same person', async () => {
    const sender = await start('5 marla chahiye, 0312-9988776', SAMPLE_LEAD);
    model.drafts = [payment('A-133')];
    const body = 'A-133 ki late fee?';
    const { items } = viewOf(await sender.post('/v1/chat').send({ body }).expect(200));
    expect(items.map((item) => item.body)).toEqual(['5 marla chahiye, 0312-9988776', body]);
    expect(items[1]?.state).toBe('READING');
    expect((await seenByStaff(items[1]?.id ?? '')).senderName).toBe('Bilal');
    await worker.whenIdle();
  });

  it('takes a voice note, and plays it only to the sender and staff', async () => {
    const sender = visitor();
    model.drafts = [payment('A-133')];
    const view = viewOf(
      await sender.post('/v1/chat').field(PERSON).attach('files', OGG, 'note.ogg').expect(200),
    );
    const file = lastOf(view).files[0];
    expect(file?.kind).toBe('VOICE');
    const path = `/v1/chat/files/${file?.id ?? ''}`;
    await sender.get(path).expect(200).expect('Content-Type', 'audio/ogg');
    await visitor().get(path).expect(404);
    const other = await start('Salam', greeting);
    await other.get(path).expect(404);
    await worker.whenIdle();
  });
});

describe('an answer by voice', () => {
  it('is read, and stays with the answer instead of the message', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    model.drafts = [payment('A-133')];
    const view = viewOf(await sender.post('/v1/chat').attach('files', OGG, 'note.ogg').expect(200));
    expect(model.seen.at(-1)).toMatch(/later answer\]\\+n\[Voice note transcript\]/);
    const item = lastOf(view);
    expect(item).toMatchObject({
      state: 'RECEIVED',
      files: [],
      answers: [{ body: null, files: [{ kind: 'VOICE' }] }],
    });
    const { attachments, replies, status } = await seenByStaff(item.id);
    expect(status).toBe('AWAITING_REVIEW');
    expect(attachments).toMatchObject([
      { replyId: replies[0]?.id, extractedText: 'Street light band hai' },
    ]);
    await sender.get(`/v1/chat/files/${attachments[0]?.id ?? ''}`).expect(200);
  });

  it('is kept for staff when it cannot be read, and is not taken twice', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    vi.spyOn(reader, 'transcribe').mockRejectedValueOnce(new Error('Groq is unavailable'));
    const view = viewOf(await sender.post('/v1/chat').attach('files', OGG, 'note.ogg').expect(200));
    expect(lastOf(view)).toMatchObject({ state: 'RECEIVED', answers: [{ body: null }] });
    await sender
      .post('/v1/chat')
      .attach('files', OGG, 'note.ogg')
      .expect(400, /already have/);
    expect((await seenByStaff(lastOf(view).id)).status).toBe('NEEDS_INFO');
  });
});

describe('what the sender page refuses', () => {
  it('shows a stranger nothing, and ignores a made-up cookie', async () => {
    await start('Late fee kyun lagi hai?', payment(null));
    expect(await read(visitor())).toEqual({ senderName: null, items: [], takesAnswer: false });
    const response = await visitor()
      .post('/v1/chat')
      .set('Cookie', 'one_inbox_chat=chosen')
      .send({ ...PERSON, body: 'Salam' })
      .expect(200);
    expect(response.headers['set-cookie']?.[0]).toMatch(/^one_inbox_chat=[\w-]{43};.*HttpOnly/);
  });

  it('does not open the staff side', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    await sender.get('/v1/messages').expect(401);
    await sender.get(`/v1/messages/${lastOf(await read(sender)).id}`).expect(401);
  });

  it('explains what is missing or not allowed', async () => {
    await visitor()
      .post('/v1/chat')
      .send({ body: 'Salam' })
      .expect(400, /your name/);
    await visitor()
      .post('/v1/chat')
      .send({ senderName: 'Bilal', body: 'Salam' })
      .expect(400, /mobile number/);
    await visitor().post('/v1/chat').send(PERSON).expect(400);
    await visitor()
      .post('/v1/chat')
      .send({ ...PERSON, body: 'x'.repeat(2_001) })
      .expect(400);
    await visitor()
      .post('/v1/chat')
      .send({ ...PERSON, body: 'Hi', channel: 'WHATSAPP' })
      .expect(400);
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    await sender
      .post('/v1/chat')
      .send({})
      .expect(400, /your answer/);
  });

  it('stops after a day’s worth of messages, for one conversation and for all', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment('A-133'));
    const { chatHash } = await prisma.message.findUniqueOrThrow({
      where: { id: lastOf(await read(sender)).id },
    });
    const fill = (hash: string | null, count: number) =>
      prisma.message.createMany({
        data: Array.from({ length: count }, () => ({
          channel: 'WEB' as const,
          chatHash: hash,
          body: 'x',
          receivedAt: new Date(0),
          status: 'COMPLETED' as const,
        })),
      });
    await fill(chatHash, CHAT_LIMITS.perConversation - 1);
    await sender
      .post('/v1/chat')
      .send({ body: 'one more' })
      .expect(429, /tomorrow/);

    const someone = { ...PERSON, body: 'Salam' };
    await visitor().post('/v1/chat').send(someone).expect(200);
    await worker.whenIdle();
    await fill('f'.repeat(64), CHAT_LIMITS.total);
    await visitor().post('/v1/chat').send(someone).expect(429);
    // Staff can go on adding messages.
    await staff().get('/v1/messages').expect(200);
  });

  it('forgets the conversation in the browser, but not in the inbox', async () => {
    const sender = await start('Late fee kyun lagi hai?', payment(null));
    await sender.post('/v1/chat/leave').expect(204);
    expect((await read(sender)).items).toEqual([]);
    const { items } = (await staff().get('/v1/messages?q=Late fee kyun').expect(200))
      .body as MessagePage;
    expect(items).toHaveLength(1);
  });
});

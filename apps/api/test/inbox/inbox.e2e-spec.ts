// The inbox over HTTP, through storage, the job queue and the agent, with scripted AI answers.
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { InboxOverview, MessageDetail, MessagePage, MessageReceipt } from '@one-inbox/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiLimitError } from '../../src/agent/ai-limit.js';
import { ChatModel } from '../../src/agent/chat-model.js';
import { MediaReader, type MediaFile } from '../../src/agent/media-reader.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { JobWorker } from '../../src/jobs/job-worker.service.js';
import { SAMPLE_LEAD as lead, ScriptedModel } from '../scripted-model.js';
import { seedSampleData, sessionCookie } from '../sessions.js';
import { TEST_UPLOAD_DIR } from '../upload-dir.js';

type App = Parameters<typeof request>[0];

class ScriptedReader extends MediaReader {
  /** What the next files contain; an Error means the service fails. */
  answers: (string | Error)[] = [];
  transcribe(file: MediaFile): Promise<string> {
    return this.next(file);
  }
  readImage(file: MediaFile): Promise<string> {
    return this.next(file);
  }
  private next(file: MediaFile): Promise<string> {
    const answer = this.answers.shift() ?? new Error('Groq is unavailable');
    if (file.data.length === 0) throw new Error('Empty file');
    return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
  }
}

const TEXT = '5 marla plot chahiye, 0312-9988776';
const OGG = Buffer.from('OggS voice note');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

let app: INestApplication<App>;
let prisma: PrismaService;
let worker: JobWorker;
const model = new ScriptedModel();
const reader = new ScriptedReader();

let http: () => ReturnType<typeof request.agent>;
const send = (fields: object) => http().post('/v1/messages').send(fields);
const receiptOf = (response: request.Response) => response.body as MessageReceipt;
const detail = async (id: string) =>
  (await http().get(`/v1/messages/${id}`).expect(200)).body as MessageDetail;
const storedFiles = () => {
  const folder = join(TEST_UPLOAD_DIR, 'messages');
  return existsSync(folder) ? readdirSync(folder).length : 0;
};
/** Runs a job that is waiting for its next attempt now instead of later. */
async function retryNow(): Promise<void> {
  await prisma.job.updateMany({ where: { status: 'PENDING' }, data: { runAfter: new Date(0) } });
  worker.kick();
  await worker.whenIdle();
}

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
  const cookie = await sessionCookie(prisma, 'ayesha.khan@staff.example');
  http = () => request.agent(app.getHttpServer()).set('Cookie', cookie);
});

beforeEach(() => {
  model.lookups = [];
  model.drafts = [];
  model.seen.length = 0;
  model.failure = new Error('Groq is unavailable');
  reader.answers = [];
});

afterEach(async () => {
  await worker.whenIdle();
  const mine = { OR: [{ externalId: null }, { externalId: { startsWith: 'e2e-' } }] };
  await prisma.job.deleteMany();
  await prisma.draft.deleteMany({ where: { message: mine } });
  await prisma.message.deleteMany({ where: mine });
});

afterAll(async () => {
  await app.close();
});

describe('POST /v1/messages', () => {
  it('stores a text message, then processes it in the background', async () => {
    model.drafts = [lead];
    const receipt = receiptOf(await send({ body: TEXT, senderPhone: '0312-9988776' }).expect(201));
    expect(receipt).toMatchObject({ status: 'RECEIVED', duplicate: false });

    await worker.whenIdle();
    expect(await detail(receipt.id)).toMatchObject({
      status: 'AWAITING_REVIEW',
      senderPhone: '+923129988776',
      drafts: [
        {
          department: 'MARKETING_LEADS',
          recordType: 'LEAD',
          status: 'PENDING_REVIEW',
          version: 1,
          warnings: [],
        },
      ],
    });
  });

  it('reads a voice note and an image and gives both to the agent', async () => {
    reader.answers = ['Mujhe 5 marla chahiye', 'Phone: 0312-9988776'];
    model.drafts = [lead];
    const { id } = receiptOf(
      await http()
        .post('/v1/messages')
        .field('channel', 'WHATSAPP')
        .attach('files', OGG, { filename: 'note.ogg', contentType: 'audio/ogg' })
        .attach('files', PNG, { filename: '../../evil.html', contentType: 'text/html' })
        .expect(201),
    );
    await worker.whenIdle();

    const message = await detail(id);
    expect(message.status).toBe('AWAITING_REVIEW');
    expect(message.attachments).toHaveLength(2);
    const prompt = model.seen.at(-1) ?? '';
    expect(prompt).toContain('Voice note transcript');
    expect(prompt).toContain('Mujhe 5 marla chahiye');
    expect(prompt).toContain('Phone: 0312-9988776');

    const image = message.attachments.find(({ kind }) => kind === 'IMAGE');
    const file = await http()
      .get(`/v1/attachments/${image?.id ?? ''}/content`)
      .expect(200);
    expect(file.headers['content-type']).toBe('image/png');
    expect(file.headers['x-content-type-options']).toBe('nosniff');
    expect(file.body).toEqual(PNG);
  });

  it('returns the first message when the same one arrives again, even at the same time', async () => {
    model.drafts = [lead];
    const message = { channel: 'WHATSAPP', externalId: 'e2e-1', body: TEXT };
    const responses = await Promise.all([send(message), send(message), send(message)]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 200, 201]);
    expect(new Set(responses.map((response) => receiptOf(response).id)).size).toBe(1);
    expect(await prisma.job.count()).toBe(1);
  });

  it.each([
    ['nothing at all', {}, 400],
    ['only spaces', { body: '   ' }, 400],
    ['a field the sender must not set', { body: TEXT, status: 'COMPLETED' }, 400],
    ['an invalid phone number', { body: TEXT, senderPhone: '123' }, 400],
  ])('refuses %s', async (_name, fields, status) => {
    await send(fields).expect(status);
    expect(await prisma.job.count()).toBe(0);
  });

  it('refuses unsupported, too large and too many files, and stores none of them', async () => {
    const before = storedFiles();
    const upload = (...files: Buffer[]) =>
      files.reduce(
        (form, file, index) => form.attach('files', file, `${String(index)}.png`),
        http().post('/v1/messages'),
      );
    const big = (bytes: number) => Buffer.concat([PNG, Buffer.alloc(bytes)]);

    await upload(PNG, Buffer.from('<html>')).expect(415);
    await upload(big(3.5 * 1024 * 1024)).expect(413);
    await upload(big(2.5 * 1024 * 1024), big(2.4 * 1024 * 1024)).expect(413);
    await upload(big(1), big(2), big(3), big(4), big(5)).expect(400);
    expect(storedFiles()).toBe(before);
  });
});

describe('background processing', () => {
  it('tries again after a failure without showing it as failed, then succeeds', async () => {
    const { id } = receiptOf(await send({ body: TEXT }).expect(201));
    await worker.whenIdle();
    expect((await detail(id)).status).toBe('RECEIVED');

    model.drafts = [lead];
    await retryNow();
    expect((await detail(id)).status).toBe('AWAITING_REVIEW');
  });

  it('gives up after three attempts, and staff can start it again', async () => {
    const { id } = receiptOf(await send({ body: TEXT }).expect(201));
    await worker.whenIdle();
    await retryNow();
    await retryNow();
    expect((await detail(id)).status).toBe('FAILED');
    expect(await prisma.agentRun.count({ where: { messageId: id } })).toBe(3);

    model.drafts = [lead];
    await http().post(`/v1/messages/${id}/process`).expect(202);
    await worker.whenIdle();
    expect((await detail(id)).status).toBe('AWAITING_REVIEW');
    await http().post(`/v1/messages/${id}/process`).expect(409);
  });

  describe('when the allowance of the AI is used up', () => {
    const attempts = (id: string) => prisma.agentRun.count({ where: { messageId: id } });
    const pausedUntil = async () =>
      ((await http().get('/v1/overview').expect(200)).body as InboxOverview).aiPausedUntil;
    const receive = async () => receiptOf(await send({ body: TEXT }).expect(201)).id;

    beforeEach(() => {
      model.failure = new AiLimitError('Limit 100, Used 100 requests per day');
    });

    it('pauses every message for an hour, says so, and then reads them', async () => {
      const first = await receive();
      await worker.whenIdle();
      const later = await receive();
      await worker.whenIdle();

      const until = await pausedUntil();
      const minutes = (new Date(until ?? 0).getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(59);
      expect(minutes).toBeLessThanOrEqual(60);
      for (const id of [first, later]) {
        expect(await detail(id)).toMatchObject({
          status: 'RECEIVED',
          queued: true,
          pausedUntil: until,
        });
      }
      const { items } = (await http().get('/v1/messages?stage=TO_DO').expect(200))
        .body as MessagePage;
      expect(items.find(({ id }) => id === later)?.pausedUntil).toBe(until);
      expect((await detail(first)).history.map(({ action }) => action)).toContain(
        'message.ai_limit_reached',
      );
      // Asking again would only use up the requests that become free.
      worker.kick();
      await worker.whenIdle();
      expect([await attempts(first), await attempts(later)]).toEqual([1, 0]);

      model.drafts = [lead, lead];
      await retryNow();
      for (const id of [first, later]) {
        expect(await detail(id)).toMatchObject({ status: 'AWAITING_REVIEW', pausedUntil: null });
      }
      expect(await pausedUntil()).toBeNull();
    });

    it('never counts the pause as a failed attempt', async () => {
      const id = await receive();
      await worker.whenIdle();
      for (let hour = 1; hour <= 4; hour++) await retryNow();
      expect(await attempts(id)).toBe(5);
      expect(await detail(id)).toMatchObject({ status: 'RECEIVED', queued: true });
    });

    it('waits with a photo instead of marking it as unreadable', async () => {
      reader.answers = [new AiLimitError('Limit 100, Used 100 requests per day')];
      const { id } = receiptOf(
        await http().post('/v1/messages').attach('files', PNG, 'slip.png').expect(201),
      );
      await worker.whenIdle();
      const message = await detail(id);
      expect(message.pausedUntil).not.toBeNull();
      expect(message.attachments[0]?.extractionStatus).toBe('PENDING');
    });

    it('lets staff go first', async () => {
      const id = await receive();
      await worker.whenIdle();
      await http().post(`/v1/messages/${id}/dismiss`).expect(204);
      expect(await detail(id)).toMatchObject({
        status: 'COMPLETED',
        queued: false,
        pausedUntil: null,
      });
      await retryNow();
      expect(await attempts(id)).toBe(1);
    });
  });

  it('uses the text when an image stays unreadable, and warns staff', async () => {
    const { id } = receiptOf(
      await http()
        .post('/v1/messages')
        .field('body', TEXT)
        .attach('files', PNG, 'slip.png')
        .expect(201),
    );
    await worker.whenIdle();
    await retryNow();
    expect((await detail(id)).status).toBe('RECEIVED');

    model.drafts = [lead];
    await retryNow();
    const message = await detail(id);
    expect(message.status).toBe('AWAITING_REVIEW');
    expect(message.attachments[0]?.extractionStatus).toBe('FAILED');
    expect(message.drafts[0]?.warnings).toEqual([expect.stringContaining('could not be read')]);
  });

  it('does not keep retrying a silent voice note', async () => {
    reader.answers = [''];
    const { id } = receiptOf(
      await http().post('/v1/messages').attach('files', OGG, 'note.ogg').expect(201),
    );
    await worker.whenIdle();
    expect((await detail(id)).status).toBe('FAILED');
    expect(await prisma.job.count({ where: { status: 'PENDING' } })).toBe(0);
    expect(model.seen).toHaveLength(0);
  });

  it('finishes a message whose process died halfway', async () => {
    const message = await prisma.message.create({
      data: { channel: 'WEB', body: TEXT, receivedAt: new Date(), status: 'PROCESSING' },
    });
    await prisma.job.create({
      data: {
        type: 'PROCESS_MESSAGE',
        payload: { messageId: message.id },
        dedupeKey: 'e2e-stale',
        status: 'RUNNING',
        attempts: 1,
        lockedAt: new Date(Date.now() - 60 * 60 * 1000),
      },
    });
    model.drafts = [lead];
    worker.kick();
    await worker.whenIdle();
    expect((await detail(message.id)).status).toBe('AWAITING_REVIEW');
  });

  it('wakes up by itself for such a message, also when nothing new arrives', async () => {
    const message = await prisma.message.create({
      data: { channel: 'WEB', body: TEXT, receivedAt: new Date(), status: 'PROCESSING' },
    });
    await prisma.job.create({
      data: {
        type: 'PROCESS_MESSAGE',
        payload: { messageId: message.id },
        dedupeKey: 'e2e-almost-stale',
        status: 'RUNNING',
        attempts: 1,
        lockedAt: new Date(Date.now() - 15 * 60 * 1000 + 1_000),
      },
    });
    model.drafts = [lead];
    worker.kick();
    await worker.whenIdle();
    expect((await detail(message.id)).status).toBe('PROCESSING');
    await vi.waitFor(
      async () => {
        expect((await detail(message.id)).status).toBe('AWAITING_REVIEW');
      },
      { timeout: 4_000, interval: 200 },
    );
  });
});

describe('GET /v1/messages', () => {
  it('lists newest first, page by page, and filters', async () => {
    const ids: string[] = [];
    for (const minute of [1, 2, 3]) {
      const { id } = await prisma.message.create({
        data: {
          channel: 'WEB',
          body: `paged ${String(minute)}`,
          receivedAt: new Date(`2030-01-01T00:0${String(minute)}:00Z`),
          status: 'FAILED',
        },
      });
      ids.unshift(id);
    }
    const page = async (query: string) =>
      (await http().get(`/v1/messages?${query}`).expect(200)).body as MessagePage;

    const first = await page('stage=TO_DO&q=paged&limit=2');
    expect(first.items.map(({ id }) => id)).toEqual(ids.slice(0, 2));
    expect(first.total).toBe(3);
    const second = await page('stage=TO_DO&q=paged&limit=2&page=2');
    expect(second).toMatchObject({ items: [{ id: ids[2] }], total: 3 });
    // Someone may still have an address open whose page no longer exists.
    expect(await page('stage=TO_DO&q=paged&limit=2&page=9')).toEqual({ items: [], total: 3 });
    await http().get('/v1/messages?page=0').expect(400);
    expect((await page('stage=TO_DO&department=SALES')).items).toEqual([]);
  });

  it('searches the text, the files, the sender and the drafts', async () => {
    model.drafts = [lead];
    reader.answers = ['Bijli ka masla'];
    const { id } = receiptOf(
      await http()
        .post('/v1/messages')
        .field('channel', 'WHATSAPP')
        .field('body', 'Salam bhai')
        .field('senderName', 'Kashif Raza')
        .field('senderPhone', '0300-7654321')
        .attach('files', OGG, 'note.ogg')
        .expect(201),
    );
    await worker.whenIdle();
    const found = async (q: string) =>
      (
        (await http().get('/v1/messages').query({ q, limit: 100 }).expect(200)).body as MessagePage
      ).items.some((item) => item.id === id);
    for (const q of ['salam', 'BIJLI', 'kashif', '0300 7654321', '5 marla']) {
      expect(await found(q), q).toBe(true);
    }
    expect(await found('something else')).toBe(false);
  });

  it('answers clearly for bad filters and unknown or malformed IDs', async () => {
    await http().get('/v1/messages?stage=NOPE').expect(400);
    await http().get('/v1/messages/not-an-id').expect(400);
    const unknown = '00000000-0000-7000-8000-000000000000';
    await http().get(`/v1/messages/${unknown}`).expect(404);
    await http().post(`/v1/messages/${unknown}/process`).expect(404);
    await http().get(`/v1/attachments/${unknown}/content`).expect(404);
  });
});

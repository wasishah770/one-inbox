// How the job queue behaves on a host like Vercel, which only lets the app work during requests.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChatModel } from '../../src/agent/chat-model.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { APP_ENV } from '../../src/config/config.module.js';
import { loadEnv } from '../../src/config/env.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { BackgroundTime } from '../../src/jobs/background-time.js';
import { JobWorker } from '../../src/jobs/job-worker.service.js';
import { SAMPLE_LEAD, ScriptedModel } from '../scripted-model.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];

/** A host that waits for the work it was told about, for as long as the test says. */
class LimitedTime extends BackgroundTime {
  milliseconds = 0;
  open = 0;
  keepAlive(work: Promise<unknown>): void {
    this.open += 1;
    void work.finally(() => (this.open -= 1));
  }
  left(): number {
    return this.milliseconds;
  }
}

const SECRET = 'cron-secret-'.padEnd(32, 'x');
const PLENTY = 300_000;

const time = new LimitedTime();
const model = new ScriptedModel();
let app: INestApplication<App>;
let prisma: PrismaService;
let worker: JobWorker;
let cookie: string;

async function start(cronSecret: string): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(APP_ENV)
    .useValue(loadEnv({ ...process.env, CRON_SECRET: cronSecret }))
    .overrideProvider(BackgroundTime)
    .useValue(time)
    .overrideProvider(ChatModel)
    .useValue(model)
    .compile();
  const created = moduleRef.createNestApplication<INestApplication<App>>();
  created.useLogger(false);
  configureApp(created);
  await created.init();
  return created;
}
const runJobs = (target: INestApplication<App>, authorization?: string) => {
  const call = request(target.getHttpServer()).get('/v1/jobs/run');
  return authorization === undefined ? call : call.set('Authorization', authorization);
};
const statusOf = async (id: string) =>
  (await prisma.message.findUniqueOrThrow({ where: { id } })).status;
/** A message that was received when there was no time left to read it. */
async function leaveBehind(runAfter = new Date()): Promise<string> {
  const { id } = await prisma.message.create({
    data: { channel: 'WEB', body: 'Salam', receivedAt: new Date(), externalId: 'limited-1' },
  });
  await prisma.job.create({
    data: {
      type: 'PROCESS_MESSAGE',
      payload: { messageId: id },
      dedupeKey: 'limited-1',
      runAfter,
    },
  });
  return id;
}

beforeAll(async () => {
  await seedSampleData();
  app = await start(SECRET);
  prisma = app.get(PrismaService);
  worker = app.get(JobWorker);
  cookie = await sessionCookie(prisma, 'ayesha.khan@staff.example');
});

beforeEach(() => {
  time.milliseconds = PLENTY;
  model.lookups = [];
  model.drafts = [SAMPLE_LEAD];
});

afterEach(async () => {
  await worker.whenIdle();
  await prisma.job.deleteMany();
  await prisma.draft.deleteMany({ where: { message: { externalId: 'limited-1' } } });
  await prisma.message.deleteMany({ where: { externalId: 'limited-1' } });
});

afterAll(async () => {
  await app.close();
});

describe('with limited time', () => {
  it('does not start on a message that it could not finish', async () => {
    const id = await leaveBehind();
    time.milliseconds = 60_000;
    worker.kick();
    await worker.whenIdle();
    expect(await statusOf(id)).toBe('RECEIVED');
    expect(await prisma.job.findFirst()).toMatchObject({ status: 'PENDING', attempts: 0 });
    expect(time.open).toBe(0);
  });

  it.each(['/v1/messages', '/v1/messages/:id'])(
    'goes on when somebody opens %s, and asks the host to wait for it',
    async (path) => {
      const id = await leaveBehind();
      await request(app.getHttpServer())
        .get(path.replace(':id', id))
        .set('Cookie', cookie)
        .expect(200);
      expect(time.open).toBeGreaterThan(0);
      await worker.whenIdle();
      expect(await statusOf(id)).toBe('AWAITING_REVIEW');
      await vi.waitFor(() => {
        expect(time.open).toBe(0);
      });
    },
  );

  it('waits for a later attempt only when it fits in the time that is left', async () => {
    await leaveBehind(new Date(Date.now() + 120_000));
    time.milliseconds = 200_000;
    worker.kick();
    await worker.whenIdle();
    await vi.waitFor(() => {
      expect(time.open).toBe(0);
    });

    time.milliseconds = PLENTY;
    worker.kick();
    await worker.whenIdle();
    await vi.waitFor(() => {
      expect(time.open).toBe(1);
    });
  });
});

describe('GET /v1/jobs/run', () => {
  it('picks up what was left behind', async () => {
    const id = await leaveBehind();
    await runJobs(app, `Bearer ${SECRET}`).expect(202, { started: true });
    await worker.whenIdle();
    expect(await statusOf(id)).toBe('AWAITING_REVIEW');
  });

  it('needs the secret; a staff login does not count', async () => {
    const id = await leaveBehind();
    await runJobs(app).expect(401);
    await runJobs(app, 'Bearer wrong').expect(401);
    await runJobs(app).set('Cookie', cookie).expect(401);
    expect(await statusOf(id)).toBe('RECEIVED');
  });

  it('is switched off when no secret is set', async () => {
    const without = await start('');
    await runJobs(without, `Bearer ${SECRET}`).expect(404);
    await without.close();
  });
});

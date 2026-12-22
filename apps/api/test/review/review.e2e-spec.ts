// Staff decisions over HTTP: who may decide, what an approval creates, and what is refused.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type {
  DraftView,
  AgentOutput,
  InboxOverview,
  MessageDetail,
  MessagePage,
  RecordDetail,
  RecordPage,
} from '@one-inbox/shared';
import request from 'supertest';
import { afterEach, afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AiLimitError } from '../../src/agent/ai-limit.js';
import { ChatModel } from '../../src/agent/chat-model.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
import { ScriptedModel } from '../scripted-model.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];

const booking = {
  plotCode: 'A-118',
  clientName: 'Usman Tariq',
  clientPhone: '+923214455667',
  pricePkr: 4_400_000,
  tokenPkr: 300_000,
  tokenMethod: 'CASH',
  installmentMonths: 36,
  dealerName: 'imran',
  dealerAgency: 'Rehmat Estate',
};
const complaint = {
  plotCode: 'A-133',
  category: 'STREET_LIGHT',
  description: 'Street light off',
  since: '2026-12-15',
};

const model = new ScriptedModel();
let app: INestApplication<App>;
let prisma: PrismaService;
let admin: string;
let sales: string;
let finance: string;
let messageIds: string[] = [];

beforeAll(async () => {
  await seedSampleData();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(ChatModel)
    .useValue(model)
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  admin = await sessionCookie(prisma, 'ayesha.khan@staff.example');
  sales = await sessionCookie(prisma, 'sana.malik@staff.example');
  finance = await sessionCookie(prisma, 'faisal.iqbal@staff.example');
});

afterEach(async () => {
  model.drafts = [];
  const mine = { messageId: { in: messageIds } };
  await prisma.departmentRecord.deleteMany({ where: mine });
  await prisma.draft.deleteMany({ where: mine });
  await prisma.message.deleteMany({ where: { id: { in: messageIds } } });
  await prisma.plot.update({ where: { code: 'A-118' }, data: { status: 'AVAILABLE' } });
  messageIds = [];
});

afterAll(async () => {
  await app.close();
});

type NewDraft = Omit<Prisma.DraftCreateManyMessageInput, 'summary'>;
const bookingDraft = (changes: object = {}): NewDraft => ({
  department: 'SALES',
  recordType: 'PLOT_BOOKING',
  payload: { ...booking, ...changes },
});
const complaintDraft: NewDraft = {
  department: 'CUSTOMER_SERVICE',
  recordType: 'COMPLAINT',
  payload: complaint,
};

async function messageWith(...drafts: NewDraft[]): Promise<MessageDetail> {
  const message = await prisma.message.create({
    data: {
      channel: 'WEB',
      body: 'test',
      receivedAt: new Date('2026-12-22T05:00:00Z'),
      status: 'AWAITING_REVIEW',
    },
  });
  messageIds.push(message.id);
  for (const draft of drafts) {
    await prisma.draft.create({ data: { ...draft, summary: 'test', messageId: message.id } });
  }
  return load(message.id);
}
const load = async (id: string) =>
  (await request(app.getHttpServer()).get(`/v1/messages/${id}`).set('Cookie', admin).expect(200))
    .body as MessageDetail;
const first = (message: MessageDetail): DraftView => {
  const [draft] = message.drafts;
  if (draft === undefined) throw new Error('No draft');
  return draft;
};
const approve = (cookie: string, { id, version }: DraftView) =>
  request(app.getHttpServer())
    .post(`/v1/drafts/${id}/approve`)
    .set('Cookie', cookie)
    .send({ version });
const reject = (cookie: string, { id, version }: DraftView, reason: string) =>
  request(app.getHttpServer())
    .post(`/v1/drafts/${id}/reject`)
    .set('Cookie', cookie)
    .send({ version, reason });
const post = (cookie: string, path: string, body: object = {}) =>
  request(app.getHttpServer()).post(`/v1/${path}`).set('Cookie', cookie).send(body);
const edit = (cookie: string, draft: DraftView, changes: object) =>
  request(app.getHttpServer())
    .patch(`/v1/drafts/${draft.id}`)
    .set('Cookie', cookie)
    .send({
      version: draft.version,
      recordType: draft.recordType,
      summary: draft.summary,
      payload: draft.payload,
      ...changes,
    });

describe('approve', () => {
  it('creates one official record, reserves the plot, and closes the message', async () => {
    const message = await messageWith(bookingDraft());
    const response = await approve(sales, first(message)).expect(200);
    const { reference } = response.body as { reference: string };
    expect(reference).toMatch(/^SAL-\d{6}$/);

    const after = await load(message.id);
    expect(after.status).toBe('COMPLETED');
    expect(first(after)).toMatchObject({
      status: 'APPROVED',
      reviewedBy: 'Sana Malik',
      record: { reference, status: 'OPEN' },
    });
    const record = await prisma.departmentRecord.findFirstOrThrow({
      where: { messageId: message.id },
      include: { plot: true, dealer: true },
    });
    expect(record).toMatchObject({
      plot: { code: 'A-118', status: 'BOOKED' },
      dealer: { agencyName: 'Rehmat Estate' },
    });
    expect(
      await prisma.auditLog.count({
        where: { entityId: first(message).id, action: 'draft.approved', actorType: 'STAFF' },
      }),
    ).toBe(1);

    const list = await request(app.getHttpServer())
      .get('/v1/records?department=SALES')
      .set('Cookie', sales)
      .expect(200);
    expect((list.body as RecordPage).items[0]).toMatchObject({
      plotCode: 'A-118',
      approvedBy: 'Sana Malik',
    });
  });

  it('creates one record when approved twice at the same moment', async () => {
    const draft = first(await messageWith(bookingDraft()));
    const results = await Promise.all([approve(sales, draft), approve(admin, draft)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.departmentRecord.count({ where: { sourceDraftId: draft.id } })).toBe(1);
  });

  it('sells a plot once when two bookings of it are approved together', async () => {
    const one = first(await messageWith(bookingDraft()));
    const two = first(await messageWith(bookingDraft({ clientName: 'Someone Else' })));
    const results = await Promise.all([approve(sales, one), approve(admin, two)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await prisma.departmentRecord.count({ where: { messageId: { in: messageIds } } })).toBe(
      1,
    );
  });

  it('refuses a draft with missing details and leaves everything as it was', async () => {
    const message = await messageWith(bookingDraft({ clientName: null }));
    const response = await approve(sales, first(message)).expect(422);
    expect(response.body).toMatchObject({ missing: ['clientName'] });
    expect(first(await load(message.id)).status).toBe('PENDING_REVIEW');
  });

  it('refuses a plot that is unknown or already sold', async () => {
    await approve(sales, first(await messageWith(bookingDraft({ plotCode: 'Z-1' })))).expect(409);
    await approve(sales, first(await messageWith(bookingDraft({ plotCode: 'B-117' })))).expect(409);
    expect(await prisma.departmentRecord.count({ where: { messageId: { in: messageIds } } })).toBe(
      0,
    );
  });
});

describe('overview', () => {
  it('counts the drafts that wait for each department', async () => {
    const message = await messageWith(bookingDraft(), complaintDraft);
    const count = async () =>
      (await request(app.getHttpServer()).get('/v1/overview').set('Cookie', admin).expect(200))
        .body as InboxOverview;
    expect((await count()).waiting).toMatchObject({ SALES: 1, CUSTOMER_SERVICE: 1, FINANCE: 0 });

    const booked = message.drafts.find(({ recordType }) => recordType === 'PLOT_BOOKING');
    if (booked === undefined) throw new Error('No booking');
    await approve(sales, booked).expect(200);
    expect((await count()).waiting).toMatchObject({ SALES: 0, CUSTOMER_SERVICE: 1 });
    // The same message is done for one department and waits for the other.
    const stages = async (department: string) =>
      (
        (
          await request(app.getHttpServer())
            .get(`/v1/overview?department=${department}`)
            .set('Cookie', admin)
            .expect(200)
        ).body as InboxOverview
      ).stages;
    expect(await stages('SALES')).toEqual({ TO_DO: 0, DONE: 1 });
    expect(await stages('CUSTOMER_SERVICE')).toEqual({ TO_DO: 1, DONE: 0 });
  });
});

describe('visibility', () => {
  const get = (cookie: string, path: string) =>
    request(app.getHttpServer()).get(`/v1/${path}`).set('Cookie', cookie);
  const listed = async (cookie: string, query = '') =>
    (
      (await get(cookie, `messages?limit=100${query}`).expect(200)).body as MessagePage
    ).items.filter(({ id }) => messageIds.includes(id));

  it('shows staff the messages of their department and those nobody has read yet', async () => {
    const mixed = await messageWith(bookingDraft(), complaintDraft);
    const complaintOnly = await messageWith(complaintDraft);
    const unread = await messageWith();
    await prisma.message.update({ where: { id: unread.id }, data: { status: 'RECEIVED' } });

    expect((await listed(admin)).map(({ id }) => id).sort()).toEqual([...messageIds].sort());
    expect((await listed(sales)).map(({ id }) => id).sort()).toEqual([mixed.id, unread.id].sort());
    expect((await listed(finance)).map(({ id }) => id)).toEqual([unread.id]);

    await get(sales, `messages/${complaintOnly.id}`).expect(404);
    await request(app.getHttpServer())
      .post(`/v1/messages/${complaintOnly.id}/process`)
      .set('Cookie', sales)
      .expect(404);
    await get(finance, `messages/${unread.id}`).expect(200);
  });

  it('shows only the own draft, and the status of the own part, of a shared message', async () => {
    const message = await messageWith(bookingDraft(), complaintDraft);
    const own = (await get(sales, `messages/${message.id}`).expect(200)).body as MessageDetail;
    expect(own.drafts.map(({ recordType }) => recordType)).toEqual(['PLOT_BOOKING']);

    await approve(sales, first(own)).expect(200);
    // Done for Sales, still waiting for Customer Service.
    expect((await load(message.id)).status).toBe('AWAITING_REVIEW');
    expect(await listed(sales)).toMatchObject([
      { status: 'COMPLETED', drafts: [{ department: 'SALES', plotCode: 'A-118' }] },
    ]);
    expect((await listed(sales))[0]?.drafts).toHaveLength(1);
    expect(await listed(sales, '&stage=DONE')).toHaveLength(1);
    expect(await listed(sales, '&stage=TO_DO')).toHaveLength(0);
    expect(await listed(admin, '&stage=TO_DO')).toHaveLength(1);
  });

  it('filters by the status a draft with missing details gives the department', async () => {
    await messageWith({ ...bookingDraft(), status: 'NEEDS_INFO' }, complaintDraft);
    expect(await listed(sales, '&stage=TO_DO')).toMatchObject([{ status: 'NEEDS_INFO' }]);
    expect(await listed(sales, '&stage=DONE')).toHaveLength(0);
  });

  it('protects the files of other departments', async () => {
    const message = await messageWith(complaintDraft);
    const { id } = await prisma.attachment.create({
      data: {
        messageId: message.id,
        kind: 'IMAGE',
        contentType: 'image/png',
        sizeBytes: 1,
        sha256: '0'.repeat(64),
        storagePath: 'not-there.png',
      },
    });
    await get(sales, `attachments/${id}/content`).expect(404);
    await prisma.attachment.delete({ where: { id } });
  });

  it('limits records and counts to the own department', async () => {
    await approve(sales, first(await messageWith(bookingDraft()))).expect(200);
    await messageWith(complaintDraft);
    const records = async (cookie: string) =>
      ((await get(cookie, 'records').expect(200)).body as RecordPage).items.filter(
        ({ messageId }) => messageIds.includes(messageId),
      );
    expect(await records(admin)).toHaveLength(1);
    expect(await records(sales)).toHaveLength(1);
    expect(await records(finance)).toHaveLength(0);
    expect((await get(finance, 'overview').expect(200)).body).toMatchObject({
      waiting: { FINANCE: 0 },
    });
    expect((await get(finance, 'overview')).body).not.toHaveProperty('waiting.SALES');

    await get(finance, 'records?department=SALES').expect(403);
    await get(finance, 'messages?department=SALES').expect(403);
    await get(finance, 'messages?department=FINANCE').expect(200);
  });
});

describe('permissions', () => {
  it('lets reviewers decide only for their own department', async () => {
    const draft = first(await messageWith(bookingDraft()));
    await approve(finance, draft).expect(403);
    await reject(finance, draft, 'not ours').expect(403);
    await edit(finance, draft, { summary: 'changed' }).expect(403);
    await approve(admin, draft).expect(200);
  });
});

describe('reject', () => {
  it('needs a reason, creates no record, and cannot be undone by approving', async () => {
    const message = await messageWith(bookingDraft(), complaintDraft);
    const draft = message.drafts.find(({ recordType }) => recordType === 'PLOT_BOOKING');
    if (draft === undefined) throw new Error('No booking');
    await reject(sales, draft, ' ').expect(400);
    await reject(sales, draft, 'Client changed his mind').expect(204);

    const after = await load(message.id);
    // The complaint is still waiting.
    expect(after.status).toBe('AWAITING_REVIEW');
    expect(after.drafts.find(({ id }) => id === draft.id)).toMatchObject({
      status: 'REJECTED',
      reviewNote: 'Client changed his mind',
      record: null,
    });
    await approve(sales, { ...draft, version: 2 }).expect(409);
  });
});

describe('edit', () => {
  it('fills a missing detail, checks the draft again, and records what changed', async () => {
    const message = await messageWith({
      ...bookingDraft({ clientName: null }),
      status: 'NEEDS_INFO',
      openQuestions: ['Client ka naam?'],
      warnings: [
        'This message tries to give instructions to the system. Compare every detail with the original.',
      ],
    });
    await edit(sales, first(message), {
      payload: { ...booking, clientPhone: '0321-4455667', pricePkr: 4_300_000 },
    }).expect(204);

    const after = first(await load(message.id));
    expect(after).toMatchObject({
      status: 'PENDING_REVIEW',
      version: 2,
      openQuestions: [],
      payload: { clientName: 'Usman Tariq', clientPhone: '+923214455667' },
    });
    expect(after.warnings).toEqual([
      expect.stringContaining('instructions to the system'),
      expect.stringContaining('differs from the list price'),
    ]);
    const entry = await prisma.auditLog.findFirstOrThrow({
      where: { entityId: after.id, action: 'draft.edited' },
    });
    expect(entry.data).toMatchObject({ before: { payload: { clientName: null } } });
  });

  it('moves a draft to the right department when its type changes', async () => {
    const message = await messageWith(bookingDraft());
    await edit(sales, first(message), { recordType: 'COMPLAINT', payload: complaint }).expect(204);
    expect(first(await load(message.id))).toMatchObject({
      department: 'CUSTOMER_SERVICE',
      recordType: 'COMPLAINT',
    });
  });

  it('refuses invalid values and changes based on an old version', async () => {
    const draft = first(await messageWith(bookingDraft()));
    await edit(sales, draft, { payload: { ...booking, pricePkr: -5 } }).expect(400);
    await edit(sales, draft, { payload: complaint }).expect(400);
    await edit(sales, draft, { summary: 'first change' }).expect(204);
    await edit(sales, draft, { summary: 'based on the old version' }).expect(409);
  });
});

describe('reopen', () => {
  it('takes back a rejection, but never an approval', async () => {
    const message = await messageWith(bookingDraft());
    await reject(sales, first(message), 'Wrong plot').expect(204);
    const rejected = first(await load(message.id));
    await post(finance, `drafts/${rejected.id}/reopen`, { version: 2 }).expect(403);
    await post(sales, `drafts/${rejected.id}/reopen`, { version: 2 }).expect(204);

    const after = await load(message.id);
    expect(after.status).toBe('AWAITING_REVIEW');
    expect(first(after)).toMatchObject({
      status: 'PENDING_REVIEW',
      reviewedBy: null,
      reviewNote: null,
    });
    await approve(sales, first(after)).expect(200);
    await post(sales, `drafts/${rejected.id}/reopen`, { version: 4 }).expect(409);
  });
});

describe('reply', () => {
  const answered = (payload: object): AgentOutput => ({
    ordersToSystem: [],
    records: [
      {
        recordType: 'PLOT_BOOKING',
        payload: { ...booking, ...payload } as never,
        summary: 'With the name',
        openQuestions: [],
      },
    ],
  });
  const incomplete = () =>
    messageWith({
      ...bookingDraft({ clientName: null }),
      status: 'NEEDS_INFO',
      openQuestions: ['Client ka naam?'],
    });

  it('fills only what was empty from the answer of the sender', async () => {
    const message = await incomplete();
    model.drafts = [answered({ clientName: 'Bilal Ahmed', pricePkr: 1 })];
    const response = await post(sales, `drafts/${first(message).id}/reply`, {
      version: 1,
      text: 'Bilal Ahmed',
    }).expect(200);
    expect(response.body).toEqual({ read: true, aiLimited: false, stillMissing: 0 });
    expect(model.seen.at(-1)).toContain('Client ka naam?');

    const after = await load(message.id);
    expect(after.status).toBe('AWAITING_REVIEW');
    expect(after.replies).toMatchObject([{ body: 'Bilal Ahmed', addedBy: 'Sana Malik' }]);
    expect(first(after)).toMatchObject({
      status: 'PENDING_REVIEW',
      summary: 'With the name',
      openQuestions: [],
      payload: { clientName: 'Bilal Ahmed', pricePkr: 4_400_000 },
    });
    expect(after.history.map(({ action, who }) => [action, who])).toEqual([
      ['message.reply_added', 'Sana Malik'],
      ['draft.answer_filled', null],
    ]);
  });

  it('keeps the answer and the draft when the AI is unavailable', async () => {
    const message = await incomplete();
    const { id } = first(message);
    const response = await post(sales, `drafts/${id}/reply`, { version: 1, text: 'Bilal' });
    expect(response.body).toEqual({ read: false, aiLimited: false, stillMissing: 1 });
    const after = await load(message.id);
    expect(after.replies).toHaveLength(1);
    expect(first(after)).toMatchObject({ status: 'NEEDS_INFO', version: 1 });
  });

  it('says so when the allowance of the AI is used up', async () => {
    const { id } = first(await incomplete());
    const usual = model.failure;
    model.failure = new AiLimitError('100 requests per day');
    const response = await post(sales, `drafts/${id}/reply`, { version: 1, text: 'Bilal' });
    model.failure = usual;
    expect(response.body).toEqual({ read: false, aiLimited: true, stillMissing: 1 });
  });

  it('refuses an empty answer, another department, and a decided draft', async () => {
    const message = await incomplete();
    const path = `drafts/${first(message).id}/reply`;
    await post(sales, path, { version: 1, text: '  ' }).expect(400);
    await post(finance, path, { version: 1, text: 'Bilal' }).expect(403);
    await reject(sales, first(message), 'Not needed').expect(204);
    await post(sales, path, { version: 2, text: 'Bilal' }).expect(409);
    expect((await load(message.id)).replies).toEqual([]);
  });
});

describe('a message the AI could not read', () => {
  const failed = async () => {
    const message = await messageWith();
    await prisma.message.update({ where: { id: message.id }, data: { status: 'FAILED' } });
    return message.id;
  };

  it('can get a draft written by hand, which is checked like any other', async () => {
    const id = await failed();
    const draft = { recordType: 'PLOT_BOOKING', summary: 'By hand', payload: booking };
    await post(sales, `messages/${id}/drafts`, { ...draft, payload: complaint }).expect(400);
    await post(sales, `messages/${id}/drafts`, {
      ...draft,
      payload: { ...booking, clientName: null, pricePkr: 1 },
    }).expect(204);
    const after = await load(id);
    expect(after.status).toBe('NEEDS_INFO');
    expect(first(after)).toMatchObject({
      department: 'SALES',
      warnings: [expect.stringContaining('list price')],
    });
    expect(first(after).openQuestions).toHaveLength(1);
  });

  it('can be closed without a record', async () => {
    const id = await failed();
    await post(finance, `messages/${id}/dismiss`).expect(204);
    expect(await load(id)).toMatchObject({ status: 'COMPLETED', drafts: [] });
    const done = await request(app.getHttpServer())
      .get('/v1/messages?stage=DONE&limit=100')
      .set('Cookie', finance);
    expect((done.body as MessagePage).items.map((item) => item.id)).toContain(id);
  });

  it('must wait while the AI is reading, and keeps drafts from being dismissed', async () => {
    const id = await failed();
    await prisma.message.update({ where: { id }, data: { status: 'PROCESSING' } });
    await post(sales, `messages/${id}/dismiss`).expect(409);
    await post(sales, `messages/${id}/drafts`, {
      recordType: 'COMPLAINT',
      summary: 'x',
      payload: complaint,
    }).expect(409);
    const withDraft = await messageWith(bookingDraft());
    await post(sales, `messages/${withDraft.id}/dismiss`).expect(409);
    await post(finance, `messages/${withDraft.id}/dismiss`).expect(404);
  });
});

describe('records', () => {
  const list = async (cookie: string, query: string) =>
    (
      await request(app.getHttpServer())
        .get(`/v1/records?${query}`)
        .set('Cookie', cookie)
        .expect(200)
    ).body as RecordPage;
  const approved = async () => {
    const message = await messageWith(bookingDraft());
    const response = await approve(sales, first(message)).expect(200);
    const record = first(await load(message.id)).record;
    if (record === null) throw new Error('No record');
    return { ...record, reference: (response.body as { reference: string }).reference };
  };
  const plotStatus = async () =>
    (await prisma.plot.findUniqueOrThrow({ where: { code: 'A-118' } })).status;

  it('shows all details, and finds records by number, plot and words', async () => {
    const { id, reference } = await approved();
    const detail = await request(app.getHttpServer())
      .get(`/v1/records/${id}`)
      .set('Cookie', sales)
      .expect(200);
    expect(detail.body as RecordDetail).toMatchObject({
      reference,
      amountPkr: 4_400_000,
      status: 'OPEN',
      payload: { clientName: 'Usman Tariq' },
    });
    for (const q of [reference, reference.toLowerCase(), 'a118', 'TEST']) {
      expect((await list(sales, `q=${q}`)).items.map((item) => item.id)).toContain(id);
    }
    expect((await list(sales, 'q=nothing-like-this')).items).toEqual([]);
    await request(app.getHttpServer()).get(`/v1/records/${id}`).set('Cookie', finance).expect(404);
  });

  it('can be done, opened again, and cancelled with a reason, which frees the plot', async () => {
    const { id } = await approved();
    await post(finance, `records/${id}/close`, { outcome: 'DONE' }).expect(404);
    await post(sales, `records/${id}/close`, { outcome: 'DONE' }).expect(204);
    await post(sales, `records/${id}/close`, { outcome: 'DONE' }).expect(409);
    expect((await list(sales, 'status=DONE')).items.map((item) => item.id)).toContain(id);
    expect(await plotStatus()).toBe('BOOKED');

    await post(sales, `records/${id}/reopen`).expect(204);
    await post(sales, `records/${id}/reopen`).expect(422);
    await post(sales, `records/${id}/close`, { outcome: 'CANCELLED' }).expect(400);
    const note = 'Client backed out';
    await post(sales, `records/${id}/close`, { outcome: 'CANCELLED', note }).expect(204);
    expect(await plotStatus()).toBe('AVAILABLE');
    await post(sales, `records/${id}/reopen`).expect(422);
    expect((await list(sales, 'q=A-118')).counts.CANCELLED).toBe(1);
  });

  it('are read page by page, with the total of the chosen status', async () => {
    const older = await approved();
    const note = 'Client backed out';
    await post(sales, `records/${older.id}/close`, { outcome: 'CANCELLED', note }).expect(204);
    const newer = await approved();
    const [one, two] = [await list(sales, 'limit=1'), await list(sales, 'limit=1&page=2')];
    expect([one, two].map(({ items }) => items.map(({ id }) => id))).toEqual([
      [newer.id],
      [older.id],
    ]);
    expect(one.total).toBe(one.counts.OPEN + one.counts.DONE + one.counts.CANCELLED);
    const open = await list(sales, 'status=OPEN&limit=1');
    expect(open.total).toBe(open.counts.OPEN);
  });

  it('is closed once when two people close it together', async () => {
    const { id } = await approved();
    const results = await Promise.all([
      post(sales, `records/${id}/close`, { outcome: 'DONE' }),
      post(admin, `records/${id}/close`, { outcome: 'CANCELLED', note: 'mistake' }),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([204, 409]);
  });
});

// Staff decisions over HTTP: who may decide, what an approval creates, and what is refused.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { DraftView, InboxOverview, MessageDetail, RecordPage } from '@one-inbox/shared';
import request from 'supertest';
import { afterEach, afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import type { Prisma } from '../../src/generated/prisma/client.js';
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

let app: INestApplication<App>;
let prisma: PrismaService;
let admin: string;
let sales: string;
let finance: string;
let messageIds: string[] = [];

beforeAll(async () => {
  await seedSampleData();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  admin = await sessionCookie(prisma, 'ayesha.khan@staff.example');
  sales = await sessionCookie(prisma, 'sana.malik@staff.example');
  finance = await sessionCookie(prisma, 'faisal.iqbal@staff.example');
});

afterEach(async () => {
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
      recordReference: reference,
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
      (await request(app.getHttpServer()).get('/v1/overview').set('Cookie', sales).expect(200))
        .body as InboxOverview;
    expect((await count()).waiting).toMatchObject({ SALES: 1, CUSTOMER_SERVICE: 1, FINANCE: 0 });

    const booked = message.drafts.find(({ recordType }) => recordType === 'PLOT_BOOKING');
    if (booked === undefined) throw new Error('No booking');
    await approve(sales, booked).expect(200);
    expect((await count()).waiting).toMatchObject({ SALES: 0, CUSTOMER_SERVICE: 1 });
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
      recordReference: null,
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
      warnings: ['This message tries to give instructions to the system. They were ignored.'],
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

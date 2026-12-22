// Staff accounts over HTTP: from an admin adding someone to that person's own password.
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { PasswordLink, TeamMember } from '@one-inbox/shared';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { Mailer, type PasswordLinkMail } from '../../src/mail/mailer.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];

const EMAIL = 'new.person@staff.example';
const PASSWORD = 'a long enough password';

/** Stands in for the mail account: keeps the emails instead of sending them. */
class TestMailer extends Mailer {
  result: PasswordLink['delivery'] = 'SENT';
  readonly mails: PasswordLinkMail[] = [];

  sendPasswordLink(mail: PasswordLinkMail) {
    this.mails.push(mail);
    return Promise.resolve(this.result);
  }
}

const mailer = new TestMailer();
let app: INestApplication<App>;
let prisma: PrismaService;
let admin: string;
let reviewer: string;

beforeAll(async () => {
  await seedSampleData();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(Mailer)
    .useValue(mailer)
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  admin = await sessionCookie(prisma, 'ayesha.khan@staff.example');
  reviewer = await sessionCookie(prisma, 'sana.malik@staff.example');
});

afterEach(async () => {
  mailer.result = 'SENT';
  mailer.mails.length = 0;
  await prisma.staff.deleteMany({ where: { email: EMAIL } });
});
afterAll(async () => {
  await app.close();
});

const post = (cookie: string, path: string, body: object = {}) =>
  request(app.getHttpServer()).post(`/v1/${path}`).set('Cookie', cookie).send(body);
const patch = (cookie: string, id: string, body: object) =>
  request(app.getHttpServer()).patch(`/v1/staff/${id}`).set('Cookie', cookie).send(body);
const me = (cookie: string) =>
  request(app.getHttpServer()).get('/v1/auth/me').set('Cookie', cookie);
const cookieOf = (response: request.Response) =>
  String(response.headers['set-cookie']).split(';')[0] ?? '';
const person = { fullName: 'New Person', email: EMAIL, department: 'FINANCE' };
const add = async () => (await post(admin, 'staff', person).expect(201)).body as PasswordLink;
const setPassword = ({ token }: PasswordLink, password = PASSWORD) =>
  post('', 'auth/link/password', { token, password });
const member = async (id: string) => {
  const response = await request(app.getHttpServer())
    .get('/v1/staff')
    .set('Cookie', admin)
    .expect(200);
  expect(JSON.stringify(response.body)).not.toMatch(/hash|token|scrypt/i);
  return (response.body as TeamMember[]).find((item) => item.id === id);
};

describe('a new colleague', () => {
  it('gets a link that works once, chooses a password, and is logged in', async () => {
    const link = await add();
    expect(await member(link.staffId)).toMatchObject({ state: 'INVITED', department: 'FINANCE' });
    const stored = await prisma.staff.findUniqueOrThrow({ where: { id: link.staffId } });
    expect(JSON.stringify(stored)).not.toContain(link.token);

    const greeting = await post('', 'auth/link', { token: link.token }).expect(200);
    expect(greeting.body).toEqual({ fullName: 'New Person', email: EMAIL });
    await setPassword(link, 'short').expect(400);
    const cookie = cookieOf(await setPassword(link).expect(200));
    expect((await me(cookie).expect(200)).body).toMatchObject({
      role: 'REVIEWER',
      department: 'FINANCE',
    });
    expect(await member(link.staffId)).toMatchObject({ state: 'ACTIVE', linkExpiresAt: null });

    await setPassword(link, 'another password').expect(410);
    await post('', 'auth/login', { email: EMAIL, password: PASSWORD }).expect(200);
  });

  it('cannot use an expired or replaced link', async () => {
    const old = await add();
    const fresh = (await post(admin, `staff/${old.staffId}/link`).expect(201)).body as PasswordLink;
    await post('', 'auth/link', { token: old.token }).expect(410);
    await prisma.staff.update({
      where: { id: old.staffId },
      data: { linkExpiresAt: new Date(Date.now() - 1) },
    });
    await setPassword(fresh).expect(410);
  });

  it('uses the link once when it is sent twice together', async () => {
    const link = await add();
    const results = await Promise.all([setPassword(link), setPassword(link)]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 410]);
  });

  it('cannot be added twice or with a bad address', async () => {
    await add();
    await post(admin, 'staff', { ...person, email: EMAIL.toUpperCase() }).expect(409);
    await post(admin, 'staff', { ...person, email: 'not-an-email' }).expect(400);
  });
});

describe('the email with the link', () => {
  const audited = async (entityId: string) => {
    const entries = await prisma.auditLog.findMany({
      where: { entityId },
      orderBy: { occurredAt: 'asc' },
    });
    expect(JSON.stringify(entries)).not.toMatch(/token|#/);
    return entries.map(({ action }) => action);
  };

  it('goes to a new colleague, and to someone who forgot their password', async () => {
    const link = await add();
    expect(link).toMatchObject({ email: EMAIL, delivery: 'SENT' });
    const to = { name: 'New Person', address: EMAIL };
    expect(mailer.mails).toEqual([
      { to, isNewAccount: true, token: link.token, expiresAt: link.expiresAt },
    ]);
    await setPassword(link).expect(200);

    const second = (await post(admin, `staff/${link.staffId}/link`).expect(201))
      .body as PasswordLink;
    expect(mailer.mails[1]).toMatchObject({ to, isNewAccount: false, token: second.token });
    await setPassword(second, 'a different password').expect(200);
    expect(await audited(link.staffId)).toEqual(
      expect.arrayContaining(['staff.added', 'staff.link_emailed', 'staff.link_created']),
    );
  });

  it('may fail: the account exists and the admin still has a working link', async () => {
    mailer.result = 'FAILED';
    const link = await add();
    expect(link.delivery).toBe('FAILED');
    expect(await audited(link.staffId)).toContain('staff.link_email_failed');
    await setPassword(link).expect(200);
  });

  it('is not sent when nothing was saved', async () => {
    await add();
    await post(admin, 'staff', person).expect(409);
    await post(reviewer, 'staff', { ...person, email: 'other@staff.example' }).expect(403);
    await post(admin, 'staff/00000000-0000-4000-8000-000000000000/link').expect(404);
    expect(mailer.mails).toHaveLength(1);
  });
});

describe('changing an account', () => {
  it('moves people between departments and makes admins', async () => {
    const link = await add();
    const cookie = cookieOf(await setPassword(link).expect(200));
    const change = { fullName: 'New Name', department: null, active: true };
    await patch(admin, link.staffId, change).expect(204);
    expect((await me(cookie)).body).toMatchObject({ role: 'ADMIN', fullName: 'New Name' });
  });

  it('logs out someone who is switched off, and cancels their link', async () => {
    const link = await add();
    const cookie = cookieOf(await setPassword(link).expect(200));
    const second = (await post(admin, `staff/${link.staffId}/link`)).body as PasswordLink;
    const off = { fullName: person.fullName, department: 'FINANCE', active: false };
    await patch(admin, link.staffId, off).expect(204);
    await me(cookie).expect(401);
    await setPassword(second).expect(410);
    await post('', 'auth/login', { email: EMAIL, password: PASSWORD }).expect(401);
    await post(admin, `staff/${link.staffId}/link`).expect(404);
    expect(await member(link.staffId)).toMatchObject({ state: 'OFF' });

    await patch(admin, link.staffId, { ...off, active: true }).expect(204);
    await post('', 'auth/login', { email: EMAIL, password: PASSWORD }).expect(200);
  });

  it('never leaves the team without an admin', async () => {
    const { id, fullName } = (await me(admin)).body as TeamMember;
    await patch(admin, id, { fullName, department: 'SALES', active: true }).expect(409);
    await patch(admin, id, { fullName, department: null, active: false }).expect(409);
  });

  it('is for admins only', async () => {
    await request(app.getHttpServer()).get('/v1/staff').set('Cookie', reviewer).expect(403);
    await post(reviewer, 'staff', person).expect(403);
    const { id } = (await me(admin)).body as TeamMember;
    await patch(reviewer, id, { fullName: 'x y', department: null, active: true }).expect(403);
    await post(reviewer, `staff/${id}/link`).expect(403);
  });
});

describe('the own password', () => {
  it('needs the current one, and logs out every other device', async () => {
    const link = await add();
    const here = cookieOf(await setPassword(link).expect(200));
    const elsewhere = cookieOf(
      await post('', 'auth/login', { email: EMAIL, password: PASSWORD }).expect(200),
    );
    const password = 'my second password';
    await post(here, 'auth/password', { currentPassword: 'wrong', password }).expect(400);
    await post(here, 'auth/password', { currentPassword: PASSWORD, password }).expect(204);
    await me(here).expect(200);
    await me(elsewhere).expect(401);
    await post('', 'auth/login', { email: EMAIL, password }).expect(200);
  });
});

import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { hashPassword } from '../../src/auth/password.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];

const EMAIL = 'sana.malik@staff.example';
const PASSWORD = 'correct horse battery';

let app: INestApplication<App>;
let prisma: PrismaService;

beforeAll(async () => {
  await seedSampleData();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  await app.init();
  prisma = app.get(PrismaService);
  await prisma.staff.update({
    where: { email: EMAIL },
    data: { passwordHash: await hashPassword(PASSWORD), failedLogins: 0, lockedUntil: null },
  });
});

afterAll(async () => {
  await prisma.staff.update({
    where: { email: EMAIL },
    data: { passwordHash: null, active: true, failedLogins: 0, lockedUntil: null },
  });
  await app.close();
});

const login = (email: string, password: string) =>
  request(app.getHttpServer()).post('/v1/auth/login').send({ email, password });
const me = (cookie: string) =>
  request(app.getHttpServer()).get('/v1/auth/me').set('Cookie', cookie);

describe('login', () => {
  it('gives a cookie scripts cannot read, which works until logout', async () => {
    const response = await login(EMAIL.toUpperCase(), PASSWORD).expect(200);
    expect(response.body).toMatchObject({ fullName: 'Sana Malik', department: 'SALES' });
    expect(JSON.stringify(response.body)).not.toMatch(/scrypt|password/i);

    const header = String(response.headers['set-cookie']);
    expect(header).toMatch(/HttpOnly/);
    expect(header).toMatch(/SameSite=Lax/);
    const cookie = header.split(';')[0] ?? '';
    await me(cookie).expect(200);

    await request(app.getHttpServer()).post('/v1/auth/logout').set('Cookie', cookie).expect(204);
    await me(cookie).expect(401);
  });

  it('gives the same answer for a wrong password, an unknown email, and no password set', async () => {
    const answers = await Promise.all([
      login(EMAIL, 'wrong'),
      login('nobody@staff.example', PASSWORD),
      login('faisal.iqbal@staff.example', PASSWORD),
    ]);
    for (const { status, body } of answers) {
      expect(status).toBe(401);
      expect(body).toEqual(answers[0].body);
    }
    await prisma.staff.updateMany({ data: { failedLogins: 0 } });
  });

  it('locks the account for a while after five wrong passwords', async () => {
    for (let attempt = 1; attempt <= 5; attempt++) await login(EMAIL, 'wrong').expect(401);
    await login(EMAIL, PASSWORD).expect(429);
    await prisma.staff.update({ where: { email: EMAIL }, data: { lockedUntil: new Date(0) } });
    await login(EMAIL, PASSWORD).expect(200);
  });
});

describe('sessions', () => {
  it('refuses missing, made-up and expired sessions, and staff who left', async () => {
    await me('').expect(401);
    await me('one_inbox_session=made-up').expect(401);
    await me(await sessionCookie(prisma, EMAIL, new Date(Date.now() - 1))).expect(401);

    const cookie = await sessionCookie(prisma, EMAIL);
    await me(cookie).expect(200);
    await prisma.staff.update({ where: { email: EMAIL }, data: { active: false } });
    await me(cookie).expect(401);
  });

  it.each([
    ['get', '/v1/messages'],
    ['post', '/v1/messages'],
    ['get', '/v1/messages/00000000-0000-7000-8000-000000000000'],
    ['post', '/v1/messages/00000000-0000-7000-8000-000000000000/process'],
    ['get', '/v1/attachments/00000000-0000-7000-8000-000000000000/content'],
    ['patch', '/v1/drafts/00000000-0000-7000-8000-000000000000'],
    ['post', '/v1/drafts/00000000-0000-7000-8000-000000000000/approve'],
    ['post', '/v1/drafts/00000000-0000-7000-8000-000000000000/reject'],
    ['get', '/v1/records'],
    ['get', '/v1/records/00000000-0000-7000-8000-000000000000'],
    ['post', '/v1/records/00000000-0000-7000-8000-000000000000/close'],
    ['post', '/v1/records/00000000-0000-7000-8000-000000000000/reopen'],
    ['post', '/v1/drafts/00000000-0000-7000-8000-000000000000/reply'],
    ['post', '/v1/drafts/00000000-0000-7000-8000-000000000000/reopen'],
    ['post', '/v1/messages/00000000-0000-7000-8000-000000000000/drafts'],
    ['post', '/v1/messages/00000000-0000-7000-8000-000000000000/dismiss'],
    ['get', '/v1/staff'],
    ['post', '/v1/staff'],
    ['patch', '/v1/staff/00000000-0000-7000-8000-000000000000'],
    ['post', '/v1/staff/00000000-0000-7000-8000-000000000000/link'],
    ['post', '/v1/auth/password'],
    ['get', '/v1/overview'],
  ] as const)('%s %s needs a login', async (method, path) => {
    await request(app.getHttpServer())[method](path).expect(401);
  });
});

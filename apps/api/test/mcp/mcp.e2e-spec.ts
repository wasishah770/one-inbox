// The MCP server over real HTTP, used by the official MCP client as any AI application would.
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { APP_ENV } from '../../src/config/config.module.js';
import { loadEnv } from '../../src/config/env.js';
import { PrismaService } from '../../src/database/prisma.service.js';
import { LookupService } from '../../src/lookup/lookup.service.js';
import { LOOKUP_TOOLS } from '../../src/lookup/lookup.tools.js';
import { seedSampleData, sessionCookie } from '../sessions.js';

type App = Parameters<typeof request>[0];

const TOKEN = 'test-token-'.padEnd(43, 'x');

async function start(mcpToken: string | undefined): Promise<INestApplication<App>> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(APP_ENV)
    .useValue(loadEnv({ ...process.env, MCP_TOKEN: mcpToken }))
    .compile();
  const created = moduleRef.createNestApplication<INestApplication<App>>();
  configureApp(created);
  await created.listen(0, '127.0.0.1');
  return created;
}

let app: INestApplication<App>;
let prisma: PrismaService;
let client: Client;

beforeAll(async () => {
  await seedSampleData();
  app = await start(TOKEN);
  prisma = app.get(PrismaService);
  const url = await app.getUrl();
  client = new Client({ name: 'test', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL('/mcp', url), {
      requestInit: { headers: { Authorization: `Bearer ${TOKEN}` } },
    }),
  );
});

afterAll(async () => {
  await client.close();
  await app.close();
});

const call = async (name: string, args: Record<string, unknown>) => {
  const { content, isError } = await client.callTool({ name, arguments: args });
  const [first] = content;
  if (first?.type !== 'text') throw new Error('No text');
  return { text: first.text, isError: isError ?? false };
};
const answer = async (name: string, args: Record<string, unknown>) =>
  JSON.parse((await call(name, args)).text) as unknown;

describe('the tools', () => {
  it('are exactly the read-only lookups of the agent', async () => {
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name)).toEqual(LOOKUP_TOOLS.map(({ name }) => name));
    expect(tools.every(({ annotations }) => annotations?.readOnlyHint === true)).toBe(true);
  });

  it('answer from the registers', async () => {
    expect(await answer('get_plot', { plotCode: 'a118' })).toMatchObject({
      code: 'A-118',
      status: 'AVAILABLE',
      listPricePkr: expect.any(Number) as unknown,
    });
    expect(await answer('get_dues', { plotCode: 'B-117' })).toMatchObject({ overdueCount: 3 });
    expect(await answer('get_plot', { plotCode: 'Z-999' })).toEqual({ error: 'No such plot' });
    expect(await answer('find_dealers', { name: 'imran' })).toMatchObject({
      dealers: [{ agencyName: 'City Estate' }, { agencyName: 'Rehmat Estate' }],
    });
    expect(await answer('search_available_plots', { sizeMarla: 5 })).toMatchObject({
      total: expect.any(Number) as unknown,
    });
  });

  it('never give out ID card numbers or complete phone numbers', async () => {
    const owner = await prisma.owner.findFirstOrThrow({
      where: { phone: { not: null }, plots: { some: {} } },
      include: { plots: true },
    });
    const { text } = await call('find_owners', { name: owner.fullName });
    expect(text).toContain(owner.fullName);
    expect(text).not.toMatch(/\d{7,}/);
    expect(text).not.toMatch(/cnic/i);
  });

  it('refuse wrong arguments and unknown tools', async () => {
    expect((await call('get_plot', { plotCode: 5 })).isError).toBe(true);
    expect((await call('get_plot', { plotCode: 'A-118', extra: 'x' })).isError).toBe(true);
    await expect(call('approve_draft', { id: '1' })).rejects.toThrow();
  });

  it('write every call to the audit log', async () => {
    const since = new Date();
    await call('get_plot', { plotCode: 'A-133' });
    const entries = await prisma.auditLog.findMany({
      where: { action: 'mcp.tool_called', occurredAt: { gte: since } },
    });
    expect(entries).toMatchObject([
      { actorId: 'mcp', entityId: 'get_plot', data: { arguments: { plotCode: 'A-133' } } },
    ]);
  });

  it('hide the details of an internal error', async () => {
    const broken = vi
      .spyOn(app.get(LookupService), 'getPlot')
      .mockRejectedValueOnce(new Error('connect postgresql://user:secret@host'));
    const result = await call('get_plot', { plotCode: 'A-118' });
    broken.mockRestore();
    expect(result).toEqual({ isError: true, text: expect.stringMatching(/failed/) as unknown });
    expect(result.text).not.toMatch(/secret/);
  });
});

describe('access', () => {
  const list = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} };
  const post = (target: INestApplication<App>) =>
    request(target.getHttpServer())
      .post('/mcp')
      .set('Accept', 'application/json, text/event-stream')
      .send(list);

  it('needs the token; a staff login does not count', async () => {
    const response = await post(app).expect(401);
    expect(response.headers['www-authenticate']).toBe('Bearer');
    await post(app).set('Authorization', 'Bearer wrong').expect(401);
    await post(app).set('Authorization', TOKEN).expect(401);
    const cookie = await sessionCookie(prisma, 'ayesha.khan@staff.example');
    await post(app).set('Cookie', cookie).expect(401);
    await request(app.getHttpServer()).get('/mcp').expect(401);
  });

  it('does not open the rest of the API', async () => {
    await request(app.getHttpServer())
      .get('/v1/messages')
      .set('Authorization', `Bearer ${TOKEN}`)
      .expect(401);
  });

  it('is switched off when no token is set', async () => {
    const without = await start(undefined);
    await post(without).set('Authorization', `Bearer ${TOKEN}`).expect(404);
    await without.close();
  });
});

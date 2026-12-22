import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, describe, it, vi } from 'vitest';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/database/prisma.service.js';

// The HTTP server type supertest accepts. Derived from its signature, because the
// `supertest/types` subpath is not exported under Node module resolution.
type App = Parameters<typeof request>[0];

describe('Health (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/health returns ok', async () => {
    await request(app.getHttpServer()).get('/v1/health').expect(200, { status: 'ok' });
  });

  it('GET /v1/health/ready returns ok when the database answers', async () => {
    await request(app.getHttpServer())
      .get('/v1/health/ready')
      .expect(200, { status: 'ok', database: 'up' });
  });

  it('GET /v1/health/ready returns 503 without connection details when it does not', async () => {
    app.useLogger(false);
    vi.spyOn(app.get(PrismaService), '$queryRaw').mockRejectedValue(
      new Error('connect ECONNREFUSED db.internal:5432'),
    );
    await request(app.getHttpServer())
      .get('/v1/health/ready')
      .expect(503, { status: 'error', database: 'down' });
  });

  it('unprefixed routes are not served', async () => {
    await request(app.getHttpServer()).get('/health').expect(404);
  });
});

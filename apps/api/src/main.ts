import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { loadLocalEnvFile } from './config/local-env-file.js';
import { JobWorker } from './jobs/job-worker.service.js';

async function bootstrap(): Promise<void> {
  loadLocalEnvFile();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  const { nodeEnv, port, onVercel } = app.get<AppEnv>(APP_ENV);
  // In development, accept connections from this computer only.
  await (nodeEnv === 'development' ? app.listen(port, 'localhost') : app.listen(port));
  // Pick up jobs left over from the last run. On Vercel this needs a request, which gives it time.
  if (!onVercel) app.get(JobWorker).kick();
}

bootstrap().catch((error: unknown) => {
  console.error('API failed to start', error);
  process.exit(1);
});

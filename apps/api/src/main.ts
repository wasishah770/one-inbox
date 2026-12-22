import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';
import { APP_ENV } from './config/config.module.js';
import type { AppEnv } from './config/env.js';
import { loadLocalEnvFile } from './config/local-env-file.js';

async function bootstrap(): Promise<void> {
  loadLocalEnvFile();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(app.get<AppEnv>(APP_ENV).port);
}

bootstrap().catch((error: unknown) => {
  console.error('API failed to start', error);
  process.exit(1);
});

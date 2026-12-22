import type { INestApplication } from '@nestjs/common';

export const API_PREFIX = 'v1';

/**
 * Application-wide HTTP configuration. Used by main.ts and by the e2e tests,
 * so tests exercise the same routing as the running app.
 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  app.enableShutdownHooks();
}

import { StandardSchemaValidationPipe, type INestApplication } from '@nestjs/common';

export const API_PREFIX = 'v1';

/**
 * Application-wide HTTP configuration. Used by main.ts and by the e2e tests,
 * so tests exercise the same routing as the running app.
 */
export function configureApp(app: INestApplication): void {
  // MCP clients expect the plain address /mcp; the protocol has its own versions.
  app.setGlobalPrefix(API_PREFIX, { exclude: ['mcp'] });
  // Validates every parameter that declares a schema, e.g. @Body({ schema }).
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.enableShutdownHooks();
}

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'prisma/config';

// Local development reads the git-ignored .env.local at the repository root. Variables already
// set in the environment win, which is how tests and CI point the CLI at another database.
// On Vercel, variables come from the project settings.
const localEnvFile = resolve(import.meta.dirname, '../../.env.local');
if (process.env.VERCEL === undefined && existsSync(localEnvFile)) {
  process.loadEnvFile(localEnvFile);
}

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    // Compiled with the API build; run `pnpm --filter @one-inbox/api build` first.
    seed: 'node dist/database/seed/run.js',
  },
  datasource: {
    // The CLI runs migrations and seeding over the direct (unpooled) connection as the schema
    // owner. The API itself connects with DATABASE_URL (pooled, least-privilege role).
    // `prisma generate` does not need it, so it may be unset during a build.
    url: process.env.DATABASE_URL_UNPOOLED,
  },
});

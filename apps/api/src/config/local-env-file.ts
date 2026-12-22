import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Local development reads secrets from the git-ignored .env.local at the repository root.
 * Variables already set in the environment win. On Vercel, environment variables come from the
 * project settings instead.
 */
export function loadLocalEnvFile(): void {
  const file = resolve(import.meta.dirname, '../../../../.env.local');
  if (process.env.VERCEL === undefined && existsSync(file)) {
    process.loadEnvFile(file);
  }
}

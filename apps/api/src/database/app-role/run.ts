// First step of `pnpm db:online`. Connects as the schema owner (DATABASE_URL_UNPOOLED).
import { loadLocalEnvFile } from '../../config/local-env-file.js';
import { appUrlTemplate, setUpAppRole } from './app-role.js';

async function run(): Promise<void> {
  loadLocalEnvFile();
  const { DATABASE_URL_UNPOOLED: url, APP_DB_PASSWORD: password } = process.env;
  if (!url) throw new Error('DATABASE_URL_UNPOOLED is not set');
  if (!password) throw new Error('APP_DB_PASSWORD is not set');
  if (['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname)) {
    throw new Error('DATABASE_URL_UNPOOLED is the database on this computer, which has the role');
  }
  await setUpAppRole(url, password);
  console.log(`The role is ready. Set DATABASE_URL to:\n${appUrlTemplate(url)}`);
}

run().catch((error: unknown) => {
  console.error('Setting up the role failed:', error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

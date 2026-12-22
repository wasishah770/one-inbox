import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';
import { TEST_DATABASE_URL, TEST_DATABASE_URL_UNPOOLED } from './test/database-urls.js';
import { TEST_UPLOAD_DIR } from './test/upload-dir.js';

// Vitest's default transform does not emit decorator metadata.
// NestJS dependency injection needs it, so tests are compiled with SWC instead.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    environment: 'node',
    include: ['{src,test}/**/*.spec.ts', 'test/**/*.{int,e2e}-spec.ts'],
    globalSetup: './test/global-setup.ts',
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: TEST_DATABASE_URL,
      DATABASE_URL_UNPOOLED: TEST_DATABASE_URL_UNPOOLED,
      // Tests never call Groq; they use a scripted model or a fake HTTP response.
      GROQ_API_KEY: 'test-key',
      // Nor do they send emails, even where the shell has a mail account set.
      SMTP_HOST: '',
      SMTP_USER: '',
      SMTP_PASS: '',
      UPLOAD_DIR: TEST_UPLOAD_DIR,
    },
    // Integration tests share one database.
    fileParallelism: false,
  },
});

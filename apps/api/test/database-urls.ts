// Tests use the separate one_inbox_test database from docker-compose.yml. The defaults are its
// local-only credentials; CI uses the same ones.
export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://one_inbox_app:one_inbox_app_local@localhost:5432/one_inbox_test';

export const TEST_DATABASE_URL_UNPOOLED =
  process.env.TEST_DATABASE_URL_UNPOOLED ??
  'postgresql://one_inbox:one_inbox_local@localhost:5432/one_inbox_test';

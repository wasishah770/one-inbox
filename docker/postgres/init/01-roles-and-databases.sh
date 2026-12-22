#!/bin/sh
# Runs once, when the database volume is first created.
# - one_inbox (POSTGRES_USER) owns the schema and runs migrations and seeding.
# - one_inbox_app is what the API connects as: it can read and write rows but cannot change the
#   schema, so a bug or an injected query cannot drop or alter tables.
# - one_inbox_test is a separate database for the automated tests.
set -eu

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v app_password="$APP_DB_PASSWORD" <<'EOSQL'
CREATE ROLE one_inbox_app LOGIN PASSWORD :'app_password';
CREATE DATABASE one_inbox_test OWNER one_inbox;
EOSQL

for db in one_inbox one_inbox_test; do
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$db" <<EOSQL
GRANT CONNECT ON DATABASE $db TO one_inbox_app;
GRANT USAGE ON SCHEMA public TO one_inbox_app;
ALTER DEFAULT PRIVILEGES FOR ROLE one_inbox IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO one_inbox_app;
ALTER DEFAULT PRIVILEGES FOR ROLE one_inbox IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO one_inbox_app;
EOSQL
done

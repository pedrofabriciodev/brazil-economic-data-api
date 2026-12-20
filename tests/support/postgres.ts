import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { sql } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDatabase } from '../../src/shared/database/client.js';

const migrationsFolder = fileURLToPath(
  new URL('../../drizzle/', import.meta.url),
);
export const localTestDatabaseUrl =
  'postgresql://economic_api_test:local_test_only@127.0.0.1:5433/brazil_economic_data_test';
export const integrationTimeoutMs = 15_000;

export async function openIntegrationDatabase() {
  const configured = process.env.TEST_DATABASE_URL;
  if (!configured) throw new Error('TEST_DATABASE_URL is required.');
  const target = new URL(configured);
  if (
    !['postgresql:', 'postgres:'].includes(target.protocol) ||
    target.pathname !== '/brazil_economic_data_test' ||
    target.searchParams.has('options')
  ) {
    throw new Error(
      'Use the dedicated brazil_economic_data_test PostgreSQL connection.',
    );
  }
  const admin = createDatabase(target.href);
  const name = 'economic_it_' + randomUUID().replaceAll('-', '');
  try {
    // The identifier comes exclusively from randomUUID and is never read from configuration.
    await admin.db.execute(
      sql`create database ${sql.identifier(name)} template template0`,
    );
  } catch (error) {
    await admin.close();
    throw error;
  }

  target.pathname = '/' + name;
  const fixture = createDatabase(target.href);
  async function close() {
    try {
      await fixture.close();
      await admin.db.execute(sql`drop database ${sql.identifier(name)}`);
    } finally {
      await admin.close();
    }
  }
  try {
    await migrate(fixture.db, { migrationsFolder });
    return { db: fixture.db, withSession: fixture.withSession, close };
  } catch (error) {
    try {
      await close();
    } catch (cleanupError) {
      throw new AggregateError(
        [error, cleanupError],
        'Migration and fixture cleanup failed.',
      );
    }
    throw error;
  }
}

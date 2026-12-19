import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export type Database = Pick<
  ReturnType<typeof createDatabase>['db'],
  'transaction' | 'select' | 'update' | 'insert'
>;

export function createDatabase(connectionString: string) {
  const pool = new Pool({ connectionString });
  const db = drizzle({ client: pool });

  return { db, close: () => pool.end() };
}

import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export type Database = Pick<
  ReturnType<typeof createDatabase>['db'],
  'transaction' | 'select' | 'update' | 'insert'
>;
export type DatabaseSession = NodePgDatabase;

export function createDatabase(connectionString: string) {
  const pool = new Pool({ connectionString });
  const db = drizzle({ client: pool });

  return {
    db,
    close: () => pool.end(),
    async withSession<T>(work: (db: DatabaseSession) => Promise<T>) {
      const client = await pool.connect();
      let lost: Error | undefined;
      let reusable = false;
      const onError = (error: Error) => {
        lost = error;
      };
      client.on('error', onError);
      try {
        const result = await work(drizzle({ client }));
        if (lost) throw lost;
        reusable = true;
        return result;
      } finally {
        client.removeListener('error', onError);
        client.release(lost ?? !reusable);
      }
    },
  };
}

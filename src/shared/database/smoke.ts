import { sql } from 'drizzle-orm';
import { createDatabase } from './client.js';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is required for the database smoke check.');
}

const { db, close } = createDatabase(connectionString);

try {
  const result = await db.execute(sql`select current_database() as database`);
  console.log(result.rows);
} finally {
  await close();
}

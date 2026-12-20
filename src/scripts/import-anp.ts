import { parseArgs } from 'node:util';
import { collectAnpRetail } from '../modules/fuels/infrastructure/collect-anp-retail.js';
import { createDatabase } from '../shared/database/client.js';
import { runImportJob } from '../modules/imports/run-import-job.js';
const { values } = parseArgs({
  options: {
    file: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    'accept-corrections': { type: 'boolean' },
  },
});
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const database = createDatabase(process.env.DATABASE_URL);
try {
  await runImportJob(database, 'anp-retail', 'manual', (db) =>
    collectAnpRetail(db, values),
  );
} catch {
  process.exitCode = 1;
} finally {
  await database.close();
}

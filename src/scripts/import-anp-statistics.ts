import { parseArgs } from 'node:util';
import { collectAnpStatistics } from '../modules/fuels/infrastructure/collect-anp-statistics.js';
import { createDatabase } from '../shared/database/client.js';
import { runManualImport } from '../modules/imports/run-import-job.js';
const { values } = parseArgs({
  options: { file: { type: 'string' }, 'retry-of': { type: 'string' } },
});
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const database = createDatabase(process.env.DATABASE_URL);
try {
  await runManualImport(
    database,
    'anp-statistics',
    (db) => collectAnpStatistics(db, values),
    values['retry-of'],
  );
} catch {
  process.exitCode = 1;
} finally {
  await database.close();
}

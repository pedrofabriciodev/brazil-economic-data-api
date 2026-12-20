import { parseArgs } from 'node:util';
import { runManualImport } from '../modules/imports/run-import-job.js';
import { createDatabase } from '../shared/database/client.js';
import { importPtax } from '../modules/exchange-rates/infrastructure/import-ptax.js';
const { values } = parseArgs({
  options: {
    'retry-of': { type: 'string' },
    end: { type: 'string' },
    'overlap-days': { type: 'string' },
    reconcile: { type: 'boolean' },
  },
});
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const database = createDatabase(process.env.DATABASE_URL);
try {
  await runManualImport(
    database,
    'ptax',
    (db) =>
      importPtax(db, values.end, {
        overlapDays: Number(values['overlap-days'] ?? 30),
        reconcile: values.reconcile ?? false,
      }),
    values['retry-of'],
  );
} catch {
  process.exitCode = 1;
} finally {
  await database.close();
}

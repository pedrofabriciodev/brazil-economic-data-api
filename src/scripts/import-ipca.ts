import { parseArgs } from 'node:util';
import { createDatabase } from '../shared/database/client.js';
import { runManualImport } from '../modules/imports/run-import-job.js';
import { collectIbgeIpca } from '../modules/indicators/infrastructure/collect-ibge-ipca.js';

const { values } = parseArgs({
  options: { reconcile: { type: 'boolean' }, 'retry-of': { type: 'string' } },
});
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required for the IPCA import.');
const database = createDatabase(url);
try {
  await runManualImport(
    database,
    'ipca',
    (db) => collectIbgeIpca(db, { reconcile: values.reconcile ?? false }),
    values['retry-of'],
  );
} catch {
  process.exitCode = 1;
} finally {
  await database.close();
}

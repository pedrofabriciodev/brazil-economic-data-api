import { createDatabase } from '../shared/database/client.js';
import { runImportJob } from '../modules/imports/run-import-job.js';
import { collectIbgeIpca } from '../modules/indicators/infrastructure/collect-ibge-ipca.js';

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--reconcile'))
  throw new Error('Usage: npm run import:ipca -- [--reconcile]');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required for the IPCA import.');
const database = createDatabase(url);
try {
  await runImportJob(database, 'ipca', 'manual', (db) =>
    collectIbgeIpca(db, { reconcile: args.includes('--reconcile') }),
  );
} catch {
  process.exitCode = 1;
} finally {
  await database.close();
}

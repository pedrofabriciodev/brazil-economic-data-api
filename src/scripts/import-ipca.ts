import { createDatabase } from '../shared/database/client.js';
import { collectIbgeIpca } from '../modules/indicators/infrastructure/collect-ibge-ipca.js';

const args = process.argv.slice(2);
if (args.some((arg) => arg !== '--reconcile'))
  throw new Error('Usage: npm run import:ipca -- [--reconcile]');
const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL is required for the IPCA import.');
const { db, close } = createDatabase(url);
try {
  console.log(
    await collectIbgeIpca(db, { reconcile: args.includes('--reconcile') }),
  );
} finally {
  await close();
}

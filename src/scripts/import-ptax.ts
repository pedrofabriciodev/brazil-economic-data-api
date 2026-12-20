import { parseArgs } from 'node:util';
import { createDatabase } from '../shared/database/client.js';
import { importPtax } from '../modules/exchange-rates/infrastructure/import-ptax.js';
const { values } = parseArgs({
  options: {
    end: { type: 'string' },
    'overlap-days': { type: 'string' },
    reconcile: { type: 'boolean' },
  },
});
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const { db, close } = createDatabase(process.env.DATABASE_URL);
try {
  console.log(
    await importPtax(db, values.end, {
      overlapDays: Number(values['overlap-days'] ?? 30),
      reconcile: values.reconcile ?? false,
    }),
  );
} finally {
  await close();
}

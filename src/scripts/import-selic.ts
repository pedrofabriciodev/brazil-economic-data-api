import { parseArgs } from 'node:util';
import { currentSelicDate } from '../modules/indicators/application/selic-series.js';
import { z } from 'zod';
import { importSelic } from '../modules/indicators/infrastructure/import-bcb-selic.js';
import { createDatabase } from '../shared/database/client.js';

const { values } = parseArgs({
  options: {
    series: { type: 'string' },
    end: { type: 'string' },
    'overlap-days': { type: 'string' },
    reconcile: { type: 'boolean' },
  },
});
const selected = z
  .enum(['selic-target', 'selic-effective'])
  .optional()
  .parse(values.series);
const end = values.end ?? currentSelicDate();
const overlapDays = z.coerce
  .number()
  .int()
  .min(1)
  .max(3650)
  .parse(values['overlap-days'] ?? 30);
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const { db, close } = createDatabase(process.env.DATABASE_URL);
try {
  for (const series of selected
    ? [selected]
    : (['selic-target', 'selic-effective'] as const)) {
    console.log(
      await importSelic(db, series, end, {
        overlapDays,
        reconcile: values.reconcile ?? false,
      }),
    );
  }
} finally {
  await close();
}

import { createDatabase } from './shared/database/client.js';
import { currentBrazilDate, offsetDay } from './shared/dates/calendar.js';
import { collectIbgeIpca } from './modules/indicators/infrastructure/collect-ibge-ipca.js';
import { importSelic } from './modules/indicators/infrastructure/import-bcb-selic.js';
import { importPtax } from './modules/exchange-rates/infrastructure/import-ptax.js';
import { collectAnpRetail } from './modules/fuels/infrastructure/collect-anp-retail.js';
import { collectAnpStatistics } from './modules/fuels/infrastructure/collect-anp-statistics.js';
import { runImportJob } from './modules/imports/run-import-job.js';
import { startSchedules } from './modules/imports/scheduler.js';

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
const db = createDatabase(process.env.DATABASE_URL);
const stop = startSchedules(async (job, trigger, slot) => {
  await runImportJob(
    db,
    job,
    trigger,
    async (session, lastSuccess) => {
      switch (job) {
        case 'ipca':
          return collectIbgeIpca(session);
        case 'selic-target':
        case 'selic-effective':
          return importSelic(session, job, currentBrazilDate());
        case 'ptax':
          return importPtax(session);
        case 'anp-retail':
          return collectAnpRetail(
            session,
            lastSuccess
              ? { from: offsetDay(lastSuccess.toISOString().slice(0, 10), -45) }
              : {},
          );
        case 'anp-statistics':
          return collectAnpStatistics(session);
      }
    },
    slot,
  );
});
let closing = false;
async function shutdown() {
  if (closing) return;
  closing = true;
  try {
    await stop();
  } finally {
    await db.close();
  }
}
process.once('SIGINT', () => void shutdown());
process.once('SIGTERM', () => void shutdown());

import type { Database } from '../../../shared/database/client.js';
import { collectIpcaRun } from '../application/collect-ipca-run.js';
import {
  checkIpcaMetadata,
  fetchIpcaPeriods,
  fetchIpcaObservations,
} from './adapters/ibge-ipca-client.js';
import { ensureIpcaCatalog } from './repositories/ensure-ipca-catalog.js';
import { createIpcaImportRun } from './repositories/create-ipca-import-run.js';
import { startIpcaImportRun } from './repositories/start-ipca-import-run.js';
import { failIpcaImportRun } from './repositories/fail-ipca-import-run.js';
import {
  publishIpcaRun,
  readIpcaCheckpoint,
} from './repositories/publish-ipca-run.js';

export async function collectIbgeIpca(
  db: Database,
  { batchSize = 12, reconcile = false } = {},
  fetchFn: typeof fetch = fetch,
) {
  await ensureIpcaCatalog(db);
  const checkpoint = await readIpcaCheckpoint(db);
  const { runId, observations } = await collectIpcaRun(
    {
      create: () => createIpcaImportRun(db),
      start: (id) => startIpcaImportRun(db, id),
      fail: (id, failure) => failIpcaImportRun(db, id, failure),
    },
    {
      checkMetadata: () => checkIpcaMetadata(fetchFn),
      fetchPeriods: () => fetchIpcaPeriods(fetchFn),
      fetchObservations: (periods) => fetchIpcaObservations(periods, fetchFn),
    },
    reconcile ? new Map() : checkpoint.dates,
    batchSize,
  );
  try {
    return await publishIpcaRun(db, runId, checkpoint, observations);
  } catch (cause) {
    try {
      await failIpcaImportRun(db, runId, {
        code: 'IPCA_PUBLICATION_FAILED',
        message: 'IPCA publication was rolled back or could not be confirmed.',
      });
    } catch (recordingError) {
      throw new AggregateError(
        [cause, recordingError],
        'Could not record IPCA publication failure.',
        { cause: recordingError },
      );
    }
    throw cause;
  }
}

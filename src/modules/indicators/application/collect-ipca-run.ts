import {
  collectIpcaBatches,
  type IpcaProvider,
} from './collect-ipca-batches.js';

import { IpcaPayloadError } from './ipca-payload-error.js';

interface ImportRuns {
  create(): Promise<string>;
  start(runId: string): Promise<void>;
  fail(
    runId: string,
    failure: { code: string; message: string },
  ): Promise<void>;
}

export async function collectIpcaRun<T extends { periodId: string }>(
  runs: ImportRuns,
  provider: IpcaProvider<T>,
  lastSuccessfulDates: ReadonlyMap<string, string>,
  batchSize: number,
) {
  const runId = await runs.create();
  await runs.start(runId);
  const observations: (T & { sourceModifiedOn: string })[] = [];

  try {
    for await (const batch of collectIpcaBatches(
      provider,
      lastSuccessfulDates,
      batchSize,
    )) {
      observations.push(...batch);
    }
  } catch (cause) {
    try {
      await runs.fail(
        runId,
        cause instanceof IpcaPayloadError
          ? {
              code: 'IPCA_INVALID_PAYLOAD',
              message: cause.message,
            }
          : {
              code: 'IPCA_COLLECTION_FAILED',
              message:
                'Could not collect and validate the requested IBGE IPCA data.',
            },
      );
    } catch (recordingError) {
      throw new AggregateError(
        [cause, recordingError],
        `Could not record collection failure for ${runId}.`,
        { cause: recordingError },
      );
    }
    throw cause;
  }

  return { runId, observations };
}

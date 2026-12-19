import { batchIpcaPeriods } from './batch-ipca-periods.js';

export async function* readIpcaBatches<T>(
  periodIds: readonly string[],
  batchSize: number,
  fetchObservations: (periods: string[]) => Promise<T[]>,
) {
  for (const periods of batchIpcaPeriods(periodIds, batchSize)) {
    const observations = await fetchObservations(periods);
    yield observations;
  }
}

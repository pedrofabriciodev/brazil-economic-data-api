import { readIpcaBatches } from './read-ipca-batches.js';
import { selectIpcaPeriods, type IpcaPeriod } from './select-ipca-periods.js';

export interface IpcaProvider<T extends { periodId: string }> {
  checkMetadata(): Promise<void>;
  fetchPeriods(): Promise<IpcaPeriod[]>;
  fetchObservations(periodIds: readonly string[]): Promise<T[]>;
}

export async function* collectIpcaBatches<T extends { periodId: string }>(
  provider: IpcaProvider<T>,
  lastSuccessfulDates: ReadonlyMap<string, string>,
  batchSize: number,
) {
  await provider.checkMetadata();

  const available = await provider.fetchPeriods();
  const pending = selectIpcaPeriods(available, lastSuccessfulDates);
  const datesByPeriod = new Map(
    pending.map(({ periodId, sourceModifiedOn }) => [
      periodId,
      sourceModifiedOn,
    ]),
  );

  for await (const observations of readIpcaBatches(
    [...datesByPeriod.keys()],
    batchSize,
    (periodIds) => provider.fetchObservations(periodIds),
  )) {
    yield observations.map((observation) => {
      const sourceModifiedOn = datesByPeriod.get(observation.periodId);
      if (sourceModifiedOn === undefined) {
        throw new Error(
          `Missing modification date for ${observation.periodId}.`,
        );
      }

      return { ...observation, sourceModifiedOn };
    });
  }
}

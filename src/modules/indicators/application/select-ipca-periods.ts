export interface IpcaPeriod {
  periodId: string;
  sourceModifiedOn: string;
}

export function selectIpcaPeriods(
  available: readonly IpcaPeriod[],
  lastSuccessfulDates: ReadonlyMap<string, string>,
): IpcaPeriod[] {
  return available.filter(
    ({ periodId, sourceModifiedOn }) =>
      lastSuccessfulDates.get(periodId) !== sourceModifiedOn,
  );
}

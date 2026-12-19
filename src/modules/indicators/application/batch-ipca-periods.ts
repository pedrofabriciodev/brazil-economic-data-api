export function batchIpcaPeriods(
  periodIds: readonly string[],
  batchSize: number,
): string[][] {
  if (!Number.isSafeInteger(batchSize) || batchSize < 1) {
    throw new Error('IPCA batch size must be a positive integer.');
  }

  const batches: string[][] = [];

  for (let start = 0; start < periodIds.length; start += batchSize) {
    batches.push(periodIds.slice(start, start + batchSize));
  }

  return batches;
}

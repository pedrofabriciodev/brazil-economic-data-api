import { expect, it, vi } from 'vitest';
import { collectIpcaRun } from './collect-ipca-run.js';

it('records a failed second batch and propagates the original error', async () => {
  const outage = new Error('IBGE unavailable');
  const runs = {
    create: vi.fn(async () => 'run-1'),
    start: vi.fn(async () => {}),
    fail: vi.fn(async () => {}),
  };
  const provider = {
    checkMetadata: vi.fn(async () => {}),
    fetchPeriods: async () =>
      ['202401', '202402', '202403'].map((periodId) => ({
        periodId,
        sourceModifiedOn: '2024-04-10',
      })),
    fetchObservations: vi.fn(async (ids: readonly string[]) => {
      if (ids.includes('202402')) throw outage;
      return ids.map((periodId) => ({ periodId }));
    }),
  };
  await expect(collectIpcaRun(runs, provider, new Map(), 1)).rejects.toBe(
    outage,
  );
  expect(runs.start).toHaveBeenCalledExactlyOnceWith('run-1');
  expect(runs.start.mock.invocationCallOrder[0]).toBeLessThan(
    provider.checkMetadata.mock.invocationCallOrder[0]!,
  );
  expect(provider.fetchObservations.mock.calls).toEqual([
    [['202401']],
    [['202402']],
  ]);
  expect(runs.fail).toHaveBeenCalledExactlyOnceWith(
    'run-1',
    expect.objectContaining({ code: 'IPCA_COLLECTION_FAILED' }),
  );
});

import { describe, expect, it, vi } from 'vitest';

import { collectIpcaBatches } from './collect-ipca-batches.js';

const january = { periodId: '202401', sourceModifiedOn: '2024-02-08' };
const february = { periodId: '202402', sourceModifiedOn: '2024-03-12' };

describe('collectIpcaBatches', () => {
  it('matches each observation to its modification date by period ID', async () => {
    const provider = {
      checkMetadata: vi.fn().mockResolvedValue(undefined),
      fetchPeriods: vi.fn().mockResolvedValue([january, february]),
      fetchObservations: vi.fn().mockResolvedValue([
        { periodId: '202402', kind: 'numeric', value: '0.83' },
        { periodId: '202401', kind: 'numeric', value: '0.42' },
      ]),
    };

    const batches = collectIpcaBatches(provider, new Map(), 2);

    expect((await batches.next()).value).toEqual([
      { ...february, kind: 'numeric', value: '0.83' },
      { ...january, kind: 'numeric', value: '0.42' },
    ]);
    expect((await batches.next()).done).toBe(true);
    expect(provider.fetchObservations).toHaveBeenCalledExactlyOnceWith([
      '202401',
      '202402',
    ]);
  });

  it('skips the values request when all months are up to date', async () => {
    const provider = {
      checkMetadata: vi.fn().mockResolvedValue(undefined),
      fetchPeriods: vi.fn().mockResolvedValue([january]),
      fetchObservations: vi.fn(),
    };
    const checkpoint = new Map([[january.periodId, january.sourceModifiedOn]]);

    const batches = collectIpcaBatches(provider, checkpoint, 2);

    expect((await batches.next()).done).toBe(true);
    expect(provider.checkMetadata).toHaveBeenCalledOnce();
    expect(provider.fetchPeriods).toHaveBeenCalledOnce();
    expect(provider.fetchObservations).not.toHaveBeenCalled();
  });
});

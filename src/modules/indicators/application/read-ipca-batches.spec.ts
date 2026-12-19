import { describe, expect, it, vi } from 'vitest';

import { readIpcaBatches } from './read-ipca-batches.js';

describe('readIpcaBatches', () => {
  it('fetches each batch once and waits for the consumer before continuing', async () => {
    const fetchObservations = vi.fn(async (periods: string[]) =>
      periods.map((periodId) => ({ periodId })),
    );

    const batches = readIpcaBatches(
      ['202401', '202402', '202403'],
      2,
      fetchObservations,
    );

    expect(fetchObservations).not.toHaveBeenCalled();

    expect(await batches.next()).toEqual({
      done: false,
      value: [{ periodId: '202401' }, { periodId: '202402' }],
    });
    expect(fetchObservations.mock.calls).toEqual([[['202401', '202402']]]);

    expect(await batches.next()).toEqual({
      done: false,
      value: [{ periodId: '202403' }],
    });
    expect((await batches.next()).done).toBe(true);
    expect(fetchObservations.mock.calls).toEqual([
      [['202401', '202402']],
      [['202403']],
    ]);
  });

  it('propagates a failed request and skips subsequent batches', async () => {
    const fetchObservations = vi.fn(async ([periodId]: string[]) => {
      if (periodId === '202402') throw new Error('IBGE unavailable');
      return [{ periodId }];
    });

    const batches = readIpcaBatches(
      ['202401', '202402', '202403'],
      1,
      fetchObservations,
    );

    await batches.next();
    await expect(batches.next()).rejects.toThrow('IBGE unavailable');
    expect((await batches.next()).done).toBe(true);
    expect(fetchObservations.mock.calls).toEqual([[['202401']], [['202402']]]);
  });
});

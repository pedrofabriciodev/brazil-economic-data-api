import { describe, expect, it } from 'vitest';

import { batchIpcaPeriods } from './batch-ipca-periods.js';

describe('batchIpcaPeriods', () => {
  it('preserves month order and keeps the final partial batch', () => {
    expect(batchIpcaPeriods(['202401', '202402', '202403'], 2)).toEqual([
      ['202401', '202402'],
      ['202403'],
    ]);
  });

  it('returns a single full batch for an exact fit', () => {
    expect(batchIpcaPeriods(['202401', '202402'], 2)).toEqual([
      ['202401', '202402'],
    ]);
  });

  it('returns no batches when there are no pending months', () => {
    expect(batchIpcaPeriods([], 2)).toEqual([]);
  });

  it.each([0, -1, 1.5])('rejects invalid batch size %s', (batchSize) => {
    expect(() => batchIpcaPeriods(['202401'], batchSize)).toThrow(
      'IPCA batch size must be a positive integer.',
    );
  });
});

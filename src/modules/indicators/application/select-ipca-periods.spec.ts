import { describe, expect, it } from 'vitest';

import { selectIpcaPeriods } from './select-ipca-periods.js';

const january = { periodId: '202401', sourceModifiedOn: '2024-02-08' };
const february = { periodId: '202402', sourceModifiedOn: '2024-03-12' };
const march = { periodId: '202403', sourceModifiedOn: '2024-04-10' };
const available = [january, february, march];

describe('selectIpcaPeriods', () => {
  it('selects all available months on the first import', () => {
    expect(selectIpcaPeriods(available, new Map())).toEqual(available);
  });

  it('selects new and modified months and skips unchanged months', () => {
    const lastSuccessfulDates = new Map([
      [january.periodId, january.sourceModifiedOn],
      [february.periodId, '2024-03-13'],
    ]);

    expect(selectIpcaPeriods(available, lastSuccessfulDates)).toEqual([
      february,
      march,
    ]);
  });

  it('returns an empty list when all modification dates match', () => {
    const lastSuccessfulDates = new Map<string, string>();
    for (const period of available) {
      lastSuccessfulDates.set(period.periodId, period.sourceModifiedOn);
    }

    expect(selectIpcaPeriods(available, lastSuccessfulDates)).toEqual([]);
  });
});

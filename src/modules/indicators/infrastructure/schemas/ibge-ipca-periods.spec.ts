import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';

import { parseIpcaPeriods } from './ibge-ipca-periods.js';

describe('parseIpcaPeriods', () => {
  it('rejects an empty period inventory and ambiguous duplicate months', () => {
    const period = { id: '202401', modificacao: '10/07/2008' };
    expect(() => parseIpcaPeriods([])).toThrow(ZodError);
    expect(() => parseIpcaPeriods([period, period])).toThrow(ZodError);
  });
  it('preserves the reference month and converts the source modification date', () => {
    const result = parseIpcaPeriods([
      { id: '197912', modificacao: '10/07/2008' },
    ]);

    expect(result).toEqual([
      { periodId: '197912', sourceModifiedOn: '2008-07-10' },
    ]);
  });

  it('rejects an invalid reference month', () => {
    expect(() =>
      parseIpcaPeriods([{ id: '202413', modificacao: '10/07/2008' }]),
    ).toThrow(ZodError);
  });

  it('rejects an impossible modification date', () => {
    expect(() =>
      parseIpcaPeriods([{ id: '202402', modificacao: '31/02/2024' }]),
    ).toThrow(ZodError);
  });

  it('accepts February 29 in a leap year', () => {
    expect(
      parseIpcaPeriods([{ id: '202402', modificacao: '29/02/2024' }]),
    ).toEqual([{ periodId: '202402', sourceModifiedOn: '2024-02-29' }]);
  });
});

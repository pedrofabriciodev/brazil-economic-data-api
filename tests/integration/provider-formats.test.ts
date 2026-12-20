import { it, expect } from 'vitest';
import {
  calendarExamples,
  decimalExamples,
} from '../fixtures/provider-formats.js';
import {
  brazilianDate,
  monthBounds,
} from '../../src/shared/data/provider-formats.js';
import { parseIpcaValue } from '../../src/modules/indicators/infrastructure/schemas/ibge-ipca-value.js';
import { fetchSelicObservations } from '../../src/modules/indicators/infrastructure/adapters/bcb-selic-client.js';

it.each(calendarExamples)(
  'maps source month %s and its final survey date',
  (key, raw, start, end) => {
    expect(monthBounds(key)).toEqual({ start, end });
    expect(brazilianDate.parse(raw)).toBe(end);
  },
);
it.each(decimalExamples)(
  'preserves the source decimal %s across IPCA and SGS',
  async (value) => {
    expect(parseIpcaValue(value)).toEqual({ kind: 'numeric', value });
    const rows = await fetchSelicObservations(
      'selic-target',
      '2024-02-29',
      '2024-02-29',
      async () => Response.json([{ data: '29/02/2024', valor: value }]),
    );
    expect(rows[0]?.value).toBe(value);
  },
);
it('preserves unsupported IBGE literals for investigation and rejects impossible dates', () => {
  for (const raw of ['...', '', 'unrecognized'])
    expect(parseIpcaValue(raw)).toEqual({ kind: 'marker', raw });
  expect(() => monthBounds('202413')).toThrow();
  expect(brazilianDate.safeParse('29/02/2023').success).toBe(false);
});

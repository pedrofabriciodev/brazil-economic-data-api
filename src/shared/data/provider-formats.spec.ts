import { expect, it } from 'vitest';
import { calendarExamples } from '../../../tests/fixtures/provider-formats.js';
import { brazilianDate, monthBounds } from './provider-formats.js';

it.each(calendarExamples)(
  'maps source month %s and its final survey date',
  (key, raw, start, end) => {
    expect(monthBounds(key)).toEqual({ start, end });
    expect(brazilianDate.parse(raw)).toBe(end);
  },
);

it.each(['202413', '000001', '2024-02'])(
  'rejects invalid month key %s',
  (key) => {
    expect(() => monthBounds(key)).toThrow();
  },
);

it.each(['29/02/2023', '31/04/2024', '2024-02-29'])(
  'rejects invalid source date %s',
  (raw) => {
    expect(brazilianDate.safeParse(raw).success).toBe(false);
  },
);

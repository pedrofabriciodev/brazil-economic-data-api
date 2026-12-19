import { describe, expect, it } from 'vitest';

import { parseIpcaValue } from './ibge-ipca-value.js';

describe('parseIpcaValue', () => {
  it.each(['0.42', '-0.36', '0.00'])('preserves the decimal %s', (raw) => {
    expect(parseIpcaValue(raw)).toEqual({ kind: 'numeric', value: raw });
  });

  it('preserves the source marker for a month without a numeric value', () => {
    expect(parseIpcaValue('...')).toEqual({ kind: 'marker', raw: '...' });
  });
});

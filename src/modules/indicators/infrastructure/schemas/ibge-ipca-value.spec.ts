import { describe, expect, it } from 'vitest';

import { decimalExamples } from '../../../../../tests/fixtures/provider-formats.js';
import { parseIpcaValue } from './ibge-ipca-value.js';

describe('parseIpcaValue', () => {
  it.each(decimalExamples)('preserves the decimal %s', (raw) => {
    expect(parseIpcaValue(raw)).toEqual({ kind: 'numeric', value: raw });
  });

  it.each(['...', '', 'unrecognized'])(
    'keeps nonnumeric source value %j as a marker',
    (raw) => {
      expect(parseIpcaValue(raw)).toEqual({ kind: 'marker', raw });
    },
  );
});

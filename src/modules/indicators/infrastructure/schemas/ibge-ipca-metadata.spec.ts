import { describe, expect, it } from 'vitest';

import { validateIpcaMetadata } from './ibge-ipca-metadata.js';

const indexLevel = { id: 2266, unidade: 'Número-índice' };
const monthlyChange = { id: 63, unidade: '%' };

const metadata = {
  id: 1737,
  periodicidade: { frequencia: 'mensal' },
  nivelTerritorial: { Administrativo: ['N1'] },
  variaveis: [indexLevel, monthlyChange],
};

describe('validateIpcaMetadata', () => {
  it('accepts the monthly change when another variable appears first', () => {
    expect(() => validateIpcaMetadata(metadata)).not.toThrow();
  });

  it('rejects a table that lacks variable 63', () => {
    expect(() =>
      validateIpcaMetadata({ ...metadata, variaveis: [indexLevel] }),
    ).toThrow('Expected IBGE variable 63 with unit % in table 1737.');
  });

  it('rejects variable 63 when its unit changes', () => {
    expect(() =>
      validateIpcaMetadata({
        ...metadata,
        variaveis: [{ id: 63, unidade: 'Número-índice' }],
      }),
    ).toThrow('Expected IBGE variable 63 with unit % in table 1737.');
  });

  it('rejects a table without national coverage', () => {
    expect(() =>
      validateIpcaMetadata({
        ...metadata,
        nivelTerritorial: { Administrativo: ['N3'] },
      }),
    ).toThrow('IBGE table 1737 does not include national coverage (N1).');
  });
});

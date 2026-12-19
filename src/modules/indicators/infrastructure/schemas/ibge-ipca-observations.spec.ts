import { describe, expect, it } from 'vitest';

import { parseIpcaObservations } from './ibge-ipca-observations.js';

const brazil = {
  localidade: { id: '1', nivel: { id: 'N1' } },
  serie: { '202401': '0.42' },
};

function monthlyChange(series = [brazil], unidade = '%') {
  return {
    id: '63',
    unidade,
    resultados: [{ series }],
  };
}

describe('parseIpcaObservations', () => {
  it('selects the national monthly change for January 2024', () => {
    const anotherVariable = {
      ...monthlyChange(),
      id: '2266',
      unidade: 'Número-índice',
    };

    const anotherLocality = {
      localidade: { id: '35', nivel: { id: 'N3' } },
      serie: { '202401': '9.99' },
    };

    const result = parseIpcaObservations([
      anotherVariable,
      monthlyChange([anotherLocality, brazil]),
    ]);

    expect(result).toEqual([
      { periodId: '202401', kind: 'numeric', value: '0.42' },
    ]);
  });

  it('preserves a historical marker when the response unit is empty', () => {
    const result = parseIpcaObservations([
      {
        id: '63',
        unidade: '',
        resultados: [{ series: [{ ...brazil, serie: { '197912': '...' } }] }],
      },
    ]);

    expect(result).toEqual([
      { periodId: '197912', kind: 'marker', raw: '...' },
    ]);
  });

  it('rejects an explicit unit that conflicts with the metadata', () => {
    expect(() =>
      parseIpcaObservations([monthlyChange([brazil], 'Número-índice')]),
    ).toThrow('Unexpected IPCA unit');
  });

  it('rejects an ambiguous response with two national series', () => {
    expect(() =>
      parseIpcaObservations([monthlyChange([brazil, brazil])]),
    ).toThrow('Expected exactly one national IPCA series for Brazil.');
  });
});

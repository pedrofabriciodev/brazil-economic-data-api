import { expect, it } from 'vitest';
import { utils, write } from 'xlsx';
import { monthlyAnpRows } from '../../../../tests/fixtures/anp-statistics.js';
import { parseStatistics, readStatistics } from './anp-statistics.js';

const weeklyHeaders = [
  'DATA INICIAL',
  'DATA FINAL',
  'PRODUTO',
  'REGIÃO',
  'UNIDADE DE MEDIDA',
  'PREÇO MÉDIO REVENDA',
  'PREÇO MÍNIMO REVENDA',
  'PREÇO MÁXIMO REVENDA',
  'NÚMERO DE POSTOS PESQUISADOS',
];
const week = ['25/02/2024', '02/03/2024', 'GNV', 'Sudeste', 'R$/m³'];

it('keeps published decimals and distinguishes absent measures from a zero count', () => {
  expect(
    parseStatistics([
      weeklyHeaders,
      [...week, '5,2500', '-', null, 0],
      [...week, '-', '-', '-', '-'],
    ]),
  ).toEqual([
    expect.objectContaining({
      frequency: 'weekly',
      level: 'region',
      location: 'SUDESTE',
      periodStart: '2024-02-25',
      periodEnd: '2024-03-02',
      mean: '5.2500',
      minimum: null,
      maximum: null,
      sampleCount: 0,
    }),
  ]);
});

it('reports an invalid weekly span at the corresponding workbook row', () => {
  expect(() =>
    parseStatistics([
      ['Notes'],
      weeklyHeaders,
      ['25/02/2024', '03/03/2024', ...week.slice(2), 5, 4, 6, 10],
    ]),
  ).toThrow('Invalid ANP statistics at spreadsheet row 3.');
});

it('preserves published retail statistics and the monthly reference period', () => {
  expect(parseStatistics(monthlyAnpRows)).toEqual([
    {
      frequency: 'monthly',
      level: 'state',
      location: 'CEARA',
      state: 'CEARA',
      product: 'GNV',
      unit: 'R$/M3',
      periodStart: '2024-02-01',
      periodEnd: '2024-02-29',
      mean: '5.25',
      minimum: '4',
      maximum: '6',
      sampleCount: 90,
    },
  ]);
});
it.each(['biff8', 'xlsb', 'xlsx'] as const)(
  'reads an ANP-compatible %s workbook',
  async (bookType) => {
    const workbook = utils.book_new();
    utils.book_append_sheet(
      workbook,
      utils.aoa_to_sheet(monthlyAnpRows),
      'ESTADOS',
    );
    const bytes: Buffer = write(workbook, { bookType, type: 'buffer' });
    expect(await readStatistics(bytes)).toEqual(
      parseStatistics(monthlyAnpRows),
    );
  },
);

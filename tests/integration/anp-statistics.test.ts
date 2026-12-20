import { expect, it } from 'vitest';
import request from 'supertest';
import { utils, write } from 'xlsx';
import { readStatistics } from '../../src/modules/fuels/infrastructure/anp-statistics.js';
import { createApp } from '../../src/app.js';
import { parseStatistics } from '../../src/modules/fuels/infrastructure/anp-statistics.js';
import { createDatabase } from '../../src/shared/database/client.js';
import {
  dataSources,
  importRuns,
  fuelStatistics,
} from '../../src/shared/database/schema.js';

const header = [
  'MÊS',
  'PRODUTO',
  'ESTADO',
  'UNIDADE DE MEDIDA',
  'PREÇO MÉDIO REVENDA',
  'PREÇO MÍNIMO REVENDA',
  'PREÇO MÁXIMO REVENDA',
  'NÚMERO DE POSTOS PESQUISADOS',
  'PREÇO MÉDIO DISTRIBUIÇÃO',
];
const rows = [
  ['Notes'],
  header,
  [new Date('2024-02-01'), 'GNV', 'CEARÁ', 'R$/m³', 5.25, 4, 6, 90, 2.3],
];
it('preserves published retail statistics and the monthly reference period', () => {
  expect(parseStatistics(rows)).toEqual([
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
const url = process.env.TEST_DATABASE_URL;
it.each(['biff8', 'xlsb', 'xlsx'] as const)(
  'reads an ANP-compatible %s workbook',
  async (bookType) => {
    const workbook = utils.book_new();
    utils.book_append_sheet(workbook, utils.aoa_to_sheet(rows), 'ESTADOS');
    const bytes: Buffer = write(workbook, { bookType, type: 'buffer' });
    expect(await readStatistics(bytes)).toEqual(parseStatistics(rows));
  },
);
it.skipIf(!url)(
  'serves the official state mean independently of retailer prices',
  async () => {
    if (new URL(url!).pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const { db, close } = createDatabase(url!);
    const rollback = new Error('End of statistics test');
    try {
      await expect(
        db.transaction(async (tx) => {
          const sourceCode = 'anp-statistics-test';
          await tx.insert(dataSources).values({
            code: sourceCode,
            institution: 'ANP',
            resourceName: 'ANP test',
            referenceUrl: 'https://example.org',
            retrievalUrl: 'https://example.org',
            attribution: 'ANP',
          });
          const [run] = await tx
            .insert(importRuns)
            .values({ sourceCode, resourceKey: 'sample', scope: {} })
            .returning();
          await tx
            .insert(fuelStatistics)
            .values({ ...parseStatistics(rows)[0]!, importRunId: run!.id });
          const api = request(
            createApp(
              undefined,
              undefined,
              undefined,
              undefined,
              undefined,
              tx,
            ),
          );
          const path = '/api/v1/fuels/statistics';
          await api.get(path).expect(400);
          const response = await api
            .get(path)
            .query({
              frequency: 'monthly',
              level: 'state',
              location: 'Ceará',
              from: '2024-02-01',
              to: '2024-02-29',
            })
            .expect(200);
          expect(response.body.data).toContainEqual(
            expect.objectContaining({
              mean: '5.25',
              minimum: '4',
              maximum: '6',
              sampleCount: 90,
            }),
          );
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await close();
    }
  },
);

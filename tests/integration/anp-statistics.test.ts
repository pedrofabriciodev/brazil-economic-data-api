import { expect, it } from 'vitest';
import request from 'supertest';
import { monthlyAnpRows } from '../fixtures/anp-statistics.js';
import { createApp } from '../../src/app.js';
import { parseStatistics } from '../../src/modules/fuels/infrastructure/anp-statistics.js';
import { createDatabase } from '../../src/shared/database/client.js';
import {
  dataSources,
  importRuns,
  fuelStatistics,
} from '../../src/shared/database/schema.js';

const url = process.env.TEST_DATABASE_URL;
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
            .values({
              ...parseStatistics(monthlyAnpRows)[0]!,
              importRunId: run!.id,
            });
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

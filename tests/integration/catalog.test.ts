import request from 'supertest';
import { it, expect } from 'vitest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app.js';
import { createDatabase } from '../../src/shared/database/client.js';
import { ensureIpcaCatalog } from '../../src/modules/indicators/infrastructure/repositories/ensure-ipca-catalog.js';
import { createCatalogReader } from '../../src/modules/indicators/infrastructure/repositories/read-catalog.js';
import {
  catalogPath,
  catalogOperation,
} from '../../src/modules/indicators/presentation/catalog-route.js';
import { indicatorSeries } from '../../src/shared/database/schema.js';

it('distinguishes an empty catalog from unavailable storage', async () => {
  await request(createApp(undefined, undefined, async () => []))
    .get(catalogPath)
    .expect(200, { data: [] });
  const result = await request(createApp()).get(catalogPath).expect(503);
  expect(result.body.error.code).toBe('DATABASE_UNAVAILABLE');
  expect(
    catalogOperation.responses[200].content['application/json'].schema
      .properties,
  ).toHaveProperty('data');
});
const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  'serves registered metadata and attribution directly from PostgreSQL',
  async () => {
    if (new URL(url!).pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const { db, close } = createDatabase(url!);
    const rollback = new Error('End of catalog test');
    try {
      await expect(
        db.transaction(async (tx) => {
          await ensureIpcaCatalog(tx);
          const [row] = await tx
            .select()
            .from(indicatorSeries)
            .where(eq(indicatorSeries.code, 'ipca-monthly'));
          const result = await request(
            createApp(undefined, undefined, createCatalogReader(tx)),
          )
            .get(catalogPath)
            .expect(200);
          expect(result.body.data).toContainEqual(
            expect.objectContaining({
              code: row!.code,
              definition: row!.definition,
              unit: row!.unit,
              frequency: row!.frequency,
              supportedFilters: ['from', 'to', 'asOf', 'after', 'limit'],
              source: expect.objectContaining({
                code: row!.sourceCode,
                attribution: expect.any(String),
              }),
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

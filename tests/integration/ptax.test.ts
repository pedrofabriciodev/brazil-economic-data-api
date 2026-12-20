import request from 'supertest';
import { eq } from 'drizzle-orm';
import { it, expect } from 'vitest';
import {
  integrationTimeoutMs,
  openIntegrationDatabase,
} from '../support/postgres.js';
import { importPtax } from '../../src/modules/exchange-rates/infrastructure/import-ptax.js';
import { createPtaxReader } from '../../src/modules/exchange-rates/infrastructure/read-ptax.js';
import { createApp } from '../../src/app.js';
import {
  importCheckpoints,
  importRuns,
} from '../../src/shared/database/schema.js';

const url = process.env.TEST_DATABASE_URL;
const path = '/api/v1/exchange-rates/usd-brl';
it('validates PTAX filters and reports unavailable storage', async () => {
  await request(createApp())
    .get(path + '?date=1994-06-30')
    .expect(400);
  await request(createApp())
    .get(path + '?from=2024-01-01')
    .expect(400);
  await request(createApp()).get(path).expect(503);
});
it.skipIf(!url)(
  'publishes PTAX revisions and serves latest, historical and point-in-time quotations',
  async () => {
    const { db, close } = await openIntegrationDatabase();
    const rollback = new Error('End of isolated PTAX test');
    try {
      await expect(
        db.transaction(async (tx) => {
          let buy = 1;
          const source: typeof fetch = async (input) => {
            const bulletin = String(input).includes('CotacaoMoeda');
            const rows = ['1994-07-01', '1994-07-04'].flatMap((day) => {
              const close = {
                cotacaoCompra: buy,
                cotacaoVenda: 1.2,
                dataHoraCotacao: day + ' 12:00:00.350',
              };
              return bulletin
                ? [
                    {
                      ...close,
                      dataHoraCotacao: day + ' 12:00:00.3',
                      tipoBoletim: 'Intermediário',
                    },
                    { ...close, tipoBoletim: 'Fechamento' },
                  ]
                : [{ ...close, dataHoraCotacao: day + ' 12:00:00.35' }];
            });
            return Response.json({ value: rows });
          };
          const run = () => importPtax(tx, '1994-07-04', {}, source);
          expect((await run()).published).toBe(4);
          const api = request(createApp(undefined, createPtaxReader(tx)));
          const latest = await api.get(path).expect(200);
          expect(latest.body.data[0]).toMatchObject({
            buy: '1',
            quotedAt: '1994-07-04 12:00:00.350',
            bulletinType: 'Fechamento',
          });
          const cutoff = latest.body.data[0].collectedAt;
          expect((await run()).published).toBe(0);
          buy = 1.1;
          expect((await run()).published).toBe(4);
          expect((await api.get(path).expect(200)).body.data[0].buy).toBe(
            '1.1',
          );
          expect(
            (await api.get(path).query({ asOf: cutoff }).expect(200)).body
              .data[0].buy,
          ).toBe('1');
          expect(
            (await api.get(path + '?date=1994-07-01').expect(200)).body.data,
          ).toHaveLength(2);
          expect(
            (await api.get(path + '?date=1994-07-02').expect(200)).body.data,
          ).toEqual([]);
          const range = {
            from: '1994-07-01',
            to: '1994-07-04',
            view: 'closing',
            limit: 1,
          };
          const first = await api.get(path).query(range).expect(200);
          expect(first.body.nextAfter).toBe('1994-07-01');
          expect(
            (
              await api
                .get(path)
                .query({ ...range, after: first.body.nextAfter })
                .expect(200)
            ).body.nextAfter,
          ).toBeNull();
          const readCheckpoint = async () => {
            const [row] = await tx
              .select()
              .from(importCheckpoints)
              .where(eq(importCheckpoints.sourceCode, 'bcb-ptax'));
            return row;
          };
          const publishedBeforeFailure = (await api.get(path).expect(200)).body;
          const before = await readCheckpoint();
          buy = 1.2;
          let fetchedBulletins = false;
          await expect(
            importPtax(tx, '1994-07-05', {}, async (input) => {
              if (String(input).includes('CotacaoMoeda')) {
                fetchedBulletins = true;
                return source(input);
              }
              expect(fetchedBulletins).toBe(true);
              return new Response(null, { status: 503 });
            }),
          ).rejects.toThrow('503');
          expect(await readCheckpoint()).toEqual(before);
          expect((await api.get(path).expect(200)).body).toEqual(
            publishedBeforeFailure,
          );
          const failures = await tx
            .select()
            .from(importRuns)
            .where(eq(importRuns.status, 'FAILED'));
          expect(failures).toContainEqual(
            expect.objectContaining({
              failureCode: 'PTAX_IMPORT_FAILED',
              recordsPublished: 0,
            }),
          );
          const recovery = await importPtax(tx, '1994-07-05', {}, source);
          expect(recovery.published).toBe(4);
          expect(await readCheckpoint()).toMatchObject({
            lastSuccessfulRunId: recovery.runId,
            cursor: { through: '1994-07-05' },
          });
          expect((await api.get(path).expect(200)).body.data[0].buy).toBe(
            '1.2',
          );
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await close();
    }
  },
  integrationTimeoutMs,
);

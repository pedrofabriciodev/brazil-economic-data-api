import { and, asc, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createSelicReader } from '../../src/modules/indicators/infrastructure/repositories/read-selic.js';
import { expect, it } from 'vitest';
import { createDatabase } from '../../src/shared/database/client.js';
import {
  importCheckpoints,
  importRuns,
  observations,
  observationRevisions,
} from '../../src/shared/database/schema.js';
import { collectIbgeIpca } from '../../src/modules/indicators/infrastructure/collect-ibge-ipca.js';
import { readIpcaCheckpoint } from '../../src/modules/indicators/infrastructure/repositories/publish-ipca-run.js';

const testUrl = process.env.TEST_DATABASE_URL;

it.skipIf(!testUrl)(
  'imports IPCA, preserves revisions and rolls back incomplete runs',
  async () => {
    if (
      !testUrl ||
      new URL(testUrl).pathname !== '/brazil_economic_data_test'
    ) {
      throw new Error('Use the isolated brazil_economic_data_test database.');
    }
    const { db, close } = createDatabase(testUrl);
    const rollback = new Error('End of isolated test');
    const january = '990101';
    const february = '990102';
    let modified = '01/03/2024';
    let januaryValue = '0.42';
    let februaryValue = '...';
    let outage = false;
    let invalid = false;
    const fetchFixture: typeof fetch = async (input) => {
      const path = decodeURIComponent(new URL(String(input)).pathname);
      if (path.endsWith('/metadados'))
        return Response.json({
          id: 1737,
          periodicidade: { frequencia: 'mensal' },
          nivelTerritorial: { Administrativo: ['N1'] },
          variaveis: [{ id: 63, unidade: '%' }],
        });
      if (path.endsWith('/periodos'))
        return Response.json(
          [january, february].map((id) => ({ id, modificacao: modified })),
        );
      const period = path.split('/').at(-3);
      if (period !== january && period !== february)
        throw new Error('Unexpected fixture request');
      if (outage && period === february)
        return new Response(null, { status: 503 });
      if (invalid && period === february)
        return Response.json({ unexpected: true });
      return Response.json([
        {
          id: '63',
          unidade: '%',
          resultados: [
            {
              series: [
                {
                  localidade: { id: '1', nivel: { id: 'N1' } },
                  serie: {
                    [period]: period === january ? januaryValue : februaryValue,
                  },
                },
              ],
            },
          ],
        },
      ]);
    };
    try {
      await db.transaction(async (tx) => {
        await tx
          .delete(importCheckpoints)
          .where(
            and(
              eq(importCheckpoints.resourceKey, 'ipca-monthly'),
              eq(importCheckpoints.sourceCode, 'ibge-sidra-1737'),
            ),
          );
        const run = (reconcile = false) =>
          collectIbgeIpca(tx, { batchSize: 1, reconcile }, fetchFixture);
        const history = () =>
          tx
            .select({
              start: observations.periodStart,
              value: observationRevisions.value,
              revision: observationRevisions.revisionNumber,
            })
            .from(observationRevisions)
            .innerJoin(
              observations,
              eq(observations.id, observationRevisions.observationId),
            )
            .where(
              and(
                eq(observations.seriesCode, 'ipca-monthly'),
                sql`${observations.periodStart} between '9901-01-01' and '9901-02-28'`,
              ),
            )
            .orderBy(
              asc(observations.periodStart),
              asc(observationRevisions.revisionNumber),
            );
        expect(await history()).toEqual([]);
        const initial = await run();
        const api = request(
          createApp(undefined, undefined, undefined, createSelicReader(tx)),
        );
        const path = '/api/v1/indicators/ipca-monthly/observations';
        const first = await api.get(path).expect(200);
        const coverage = first.body.revisionCoverageStart;
        expect(first.body.data[0]).toMatchObject({
          date: '9901-01-01',
          value: '0.42',
        });
        expect(initial).toMatchObject({ read: 2, published: 1, markers: 1 });
        const range = { from: '9901-01-01', to: '9901-02-01' };
        expect(await run()).toMatchObject({ read: 0, published: 0 });
        januaryValue = '0.420';
        expect(await run(true)).toMatchObject({ read: 2, published: 0 });
        modified = '02/03/2024';
        januaryValue = '-0.36';
        februaryValue = '0.00';
        expect(await run()).toMatchObject({ published: 2 });
        const corrected = await api.get(path).query(range).expect(200);
        const correctedAt = corrected.body.data[0].collectedAt;
        modified = '03/03/2024';
        januaryValue = '0.42';
        februaryValue = '...';
        const last = await run();
        expect(last).toMatchObject({ published: 1, markers: 1 });
        const [completed] = await tx
          .select()
          .from(importRuns)
          .where(eq(importRuns.id, last.runId));
        expect(completed).toMatchObject({
          status: 'COMPLETED',
          recordsPublished: 1,
          scope: { markers: { [february]: '...' } },
        });
        const expected = [
          { start: '9901-01-01', value: '0.42', revision: 1 },
          { start: '9901-01-01', value: '-0.36', revision: 2 },
          { start: '9901-01-01', value: '0.42', revision: 3 },
          { start: '9901-02-01', value: '0.00', revision: 1 },
        ];
        expect(await history()).toEqual(expected);
        const current = await api.get(path).query(range).expect(200);
        expect(
          current.body.data.map((row: { value: string }) => row.value),
        ).toEqual(['0.42', '0.00']);
        expect(current.body.lastSuccessfulUpdate).toBeTruthy();
        const page = await api
          .get(path)
          .query({ ...range, limit: 1 })
          .expect(200);
        expect(page.body.nextAfter).toBe('9901-01-01');
        const next = await api
          .get(path)
          .query({ ...range, limit: 1, after: page.body.nextAfter })
          .expect(200);
        expect([...page.body.data, ...next.body.data]).toEqual(
          current.body.data,
        );
        expect(next.body.nextAfter).toBeNull();
        for (const invalid of [
          { ...range, to: '9901-02-02' },
          { ...range, after: '9901-01-02' },
          { ...range, limit: 367 },
          { ...range, sort: 'desc' },
          { ...range, from: '9800-01-01' },
        ]) {
          expect(
            (await api.get(path).query(invalid).expect(400)).body.error.code,
          ).toBe('INVALID_QUERY');
        }
        const historical = await api
          .get(path)
          .query({ ...range, asOf: coverage })
          .expect(200);
        expect(historical.body.data).toMatchObject([
          { date: '9901-01-01', value: '0.42' },
        ]);
        const beforeReversion = await api
          .get(path)
          .query({ ...range, asOf: correctedAt })
          .expect(200);
        expect(beforeReversion.body.data).toMatchObject([
          { date: '9901-01-01', value: '-0.36' },
          { date: '9901-02-01', value: '0.00' },
        ]);
        const empty = await api
          .get(path)
          .query({ ...range, asOf: '1900-01-01' })
          .expect(200);
        expect(empty.body).toMatchObject({
          data: [],
          revisionCoverageStart: coverage,
        });
        const checkpoint = await readIpcaCheckpoint(tx);
        modified = '04/03/2024';
        januaryValue = '1.01';
        outage = true;
        await expect(run()).rejects.toThrow('503');
        expect(await readIpcaCheckpoint(tx)).toEqual(checkpoint);
        outage = false;
        invalid = true;
        await expect(run()).rejects.toThrow(
          'Invalid IPCA observations payload',
        );
        expect(await readIpcaCheckpoint(tx)).toEqual(checkpoint);
        expect(await history()).toEqual(expected);
        invalid = false;
        // PostgreSQL numeric supports at most 131072 digits before the decimal.
        // Force a database error after the January revision has been written.
        februaryValue = '1'.repeat(131073);
        await expect(run()).rejects.toThrow();
        expect(await readIpcaCheckpoint(tx)).toEqual(checkpoint);
        expect(await history()).toEqual(expected);
        const failures = await tx
          .select({ code: importRuns.failureCode })
          .from(importRuns)
          .where(eq(importRuns.status, 'FAILED'));
        expect(failures).toEqual(
          expect.arrayContaining([
            { code: 'IPCA_COLLECTION_FAILED' },
            { code: 'IPCA_INVALID_PAYLOAD' },
            { code: 'IPCA_PUBLICATION_FAILED' },
          ]),
        );
        februaryValue = '0.00';
        expect(await run()).toMatchObject({ published: 1 });
        expect(await run(true)).toMatchObject({ published: 0 });
        expect(await history()).toEqual([
          ...expected.slice(0, 3),
          { start: '9901-01-01', value: '1.01', revision: 4 },
          expected[3],
        ]);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await close();
    }
  },
);

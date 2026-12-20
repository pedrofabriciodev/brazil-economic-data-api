import { eq } from 'drizzle-orm';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  integrationTimeoutMs,
  openIntegrationDatabase,
} from '../support/postgres.js';
import {
  importCheckpoints,
  importRuns,
} from '../../src/shared/database/schema.js';
import { importSelic } from '../../src/modules/indicators/infrastructure/import-bcb-selic.js';
import { createSelicReader } from '../../src/modules/indicators/infrastructure/repositories/read-selic.js';

it('rejects invalid history filters and handles a missing database', async () => {
  const api = request(createApp());
  await api
    .get('/api/v1/indicators/selic-target/observations?from=2024-01-01')
    .expect(400);
  await api
    .get('/api/v1/indicators/selic-target/observations?asOf=yesterday')
    .expect(400);
  await api.get('/api/v1/indicators/unknown/observations').expect(404);
  await api.get('/api/v1/indicators/selic-target/observations').expect(503);
});

const testUrl = process.env.TEST_DATABASE_URL;
it.skipIf(!testUrl)(
  'serves persisted Selic history and keeps successful revisions across imports and failures',
  async () => {
    const { db, close } = await openIntegrationDatabase();
    const rollback = new Error('End of test');
    try {
      await db.transaction(async (tx) => {
        let value = '11.25';
        let outage = false;
        let latestOverride: string | undefined;
        const fetchFixture: typeof fetch = async (input) => {
          if (outage) return new Response(null, { status: 503 });
          const url = new URL(String(input));
          const from = url.searchParams
            .get('dataInicial')!
            .split('/')
            .reverse()
            .join('-');
          const to = url.searchParams
            .get('dataFinal')!
            .split('/')
            .reverse()
            .join('-');
          const target = url.pathname.includes('sgs.432');
          const dates = [
            '2024-02-02',
            '2024-02-03',
            '2024-02-04',
            '2024-02-05',
          ].filter(
            (date) =>
              date >= from &&
              date <= to &&
              (target || date === '2024-02-02' || date === '2024-02-05'),
          );
          if (!dates.length) dates.push(from);
          return Response.json(
            dates.map((date) => ({
              data: date.split('-').reverse().join('/'),
              valor: target
                ? date === '2024-02-05' && latestOverride !== undefined
                  ? latestOverride
                  : value
                : '11.15',
            })),
          );
        };
        const end = '2024-02-05';
        const run = () =>
          importSelic(
            tx,
            'selic-target',
            end,
            { overlapDays: 4 },
            fetchFixture,
          );
        await run();
        await importSelic(tx, 'selic-effective', end, {}, fetchFixture);
        const api = request(createApp(createSelicReader(tx)));
        const path = '/api/v1/indicators/selic-target/observations';
        const original = await api.get(path).expect(200);
        expect(original.body.data).toHaveLength(1);
        expect(original.body.data[0]).toMatchObject({
          date: end,
          value: '11.25',
        });
        const { collectedAt } = original.body.data[0];
        expect(original.body.revisionCoverageStart).toBeTruthy();
        value = '11.250';
        expect((await run()).published).toBe(0);
        value = '11.50';
        expect((await run()).published).toBe(4);
        expect(
          (await api.get(path).query({ asOf: collectedAt })).body.data[0].value,
        ).toBe('11.25');
        expect(
          (await api.get(path).query({ asOf: '2000-01-01' })).body.data,
        ).toEqual([]);
        const range = { from: '2024-02-02', to: end, limit: 2 };
        const page = await api.get(path).query(range).expect(200);
        expect(page.body.nextAfter).toBe('2024-02-03');
        const next = await api
          .get(path)
          .query({ ...range, after: page.body.nextAfter });
        expect(next.body.data.map((r: { date: string }) => r.date)).toEqual([
          '2024-02-04',
          end,
        ]);
        const effective = await api
          .get(path.replace('selic-target', 'selic-effective'))
          .query(range);
        expect(
          effective.body.data.map((r: { date: string }) => r.date),
        ).toEqual(['2024-02-02', end]);
        const reconciled = await importSelic(
          tx,
          'selic-target',
          end,
          { reconcile: true },
          fetchFixture,
        );
        expect(reconciled.start).toBe('1999-03-05');
        expect(reconciled.published).toBeGreaterThan(0);
        expect(
          (
            await importSelic(
              tx,
              'selic-target',
              end,
              { reconcile: true },
              fetchFixture,
            )
          ).published,
        ).toBe(0);
        const before = await tx
          .select()
          .from(importCheckpoints)
          .where(eq(importCheckpoints.sourceCode, 'bcb-sgs'))
          .orderBy(importCheckpoints.resourceKey);
        const baseline = (await api.get(path).expect(200)).body;
        outage = true;
        await expect(run()).rejects.toThrow('503');
        expect((await api.get(path).expect(200)).body).toEqual(baseline);
        outage = false;
        value = 'not-a-rate';
        await expect(run()).rejects.toMatchObject({
          code: 'SGS_INVALID_PAYLOAD',
        });
        const failures = await tx
          .select({
            code: importRuns.failureCode,
            message: importRuns.failureMessage,
          })
          .from(importRuns)
          .where(eq(importRuns.sourceCode, 'bcb-sgs'));
        expect(failures).toEqual(
          expect.arrayContaining([
            {
              code: 'SGS_PROVIDER_ERROR',
              message: expect.stringContaining('HTTP 503'),
            },
            {
              code: 'SGS_INVALID_PAYLOAD',
              message: expect.stringContaining('decimal value'),
            },
          ]),
        );
        expect(
          await tx
            .select()
            .from(importCheckpoints)
            .where(eq(importCheckpoints.sourceCode, 'bcb-sgs'))
            .orderBy(importCheckpoints.resourceKey),
        ).toEqual(before);
        expect((await api.get(path).expect(200)).body).toEqual(baseline);
        value = '11.50';
        latestOverride = '11.75';
        const recovered = await run();
        expect(recovered).toMatchObject({ published: 1 });
        const [checkpoint] = await tx
          .select()
          .from(importCheckpoints)
          .where(eq(importCheckpoints.resourceKey, 'selic-target'));
        expect(checkpoint?.lastSuccessfulRunId).toBe(recovered.runId);
        const latest = (await api.get(path).expect(200)).body;
        expect(latest.data[0]).toMatchObject({ date: end, value: '11.75' });
        expect(latest.revisionCoverageStart).toBe(
          baseline.revisionCoverageStart,
        );
        expect(latest.lastSuccessfulUpdate).not.toBe(
          baseline.lastSuccessfulUpdate,
        );
        const previous = await api
          .get(path)
          .query({ asOf: baseline.data[0].collectedAt })
          .expect(200);
        expect(previous.body.data).toEqual(baseline.data);
        expect((await run()).published).toBe(0);
        throw rollback;
      });
    } catch (error) {
      if (error !== rollback) throw error;
    } finally {
      await close();
    }
  },
  integrationTimeoutMs,
);

import { and, eq, sql } from 'drizzle-orm';
import request from 'supertest';
import { expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import {
  runImportJob,
  runManualImport,
} from '../../src/modules/imports/run-import-job.js';
import { collectIbgeIpca } from '../../src/modules/indicators/infrastructure/collect-ibge-ipca.js';
import { readIpcaCheckpoint } from '../../src/modules/indicators/infrastructure/repositories/publish-ipca-run.js';
import { createSelicReader } from '../../src/modules/indicators/infrastructure/repositories/read-selic.js';
import type { DatabaseSession } from '../../src/shared/database/client.js';
import { importRuns } from '../../src/shared/database/schema.js';
import { ipcaMetadata, ipcaObservation } from '../fixtures/ipca.js';
import {
  integrationTimeoutMs,
  openIntegrationDatabase,
} from '../support/postgres.js';

it.skipIf(!process.env.TEST_DATABASE_URL)(
  'keeps published IPCA and freshness visible during throttling and timeouts, then recovers the failed scope',
  async () => {
    const database = await openIntegrationDatabase();
    const { db, close } = database;
    const paused = Promise.withResolvers<void>();
    const resume = Promise.withResolvers<void>();
    const january = '202401';
    const february = '202402';
    let phase: 'initial' | 'outage' | 'recovered' = 'initial';
    const periodsRequested: string[] = [];
    let failedRequests = 0;
    const fetchFixture: typeof fetch = async (input) => {
      const path = new URL(String(input)).pathname;
      if (path.endsWith('/metadados')) return Response.json(ipcaMetadata);
      if (path.endsWith('/periodos')) {
        return Response.json(
          [january, february].map((id) => ({
            id,
            modificacao: phase === 'initial' ? '12/03/2024' : '12/04/2024',
          })),
        );
      }
      const period = path.split('/').at(-3);
      if (period !== january && period !== february)
        throw new Error('Unexpected fixture request.');
      periodsRequested.push(period);
      if (phase === 'outage' && period === february) {
        failedRequests++;
        if (failedRequests === 1) {
          paused.resolve();
          await resume.promise;
          return new Response(null, {
            status: 429,
            headers: { 'Retry-After': '0' },
          });
        }
        throw new DOMException('Simulated timeout', 'TimeoutError');
      }
      const value =
        period === january
          ? phase === 'initial'
            ? '0.42'
            : '-0.36'
          : phase === 'initial'
            ? '0.00'
            : '...';
      return Response.json(ipcaObservation(period, value));
    };
    const collect = (session: DatabaseSession) =>
      collectIbgeIpca(session, { batchSize: 1 }, fetchFixture);
    const api = request(
      createApp(undefined, undefined, undefined, createSelicReader(db)),
    );
    const path = '/api/v1/indicators/ipca-monthly/observations';
    const range = { from: '2024-01-01', to: '2024-02-01' };
    const history = () => api.get(path).query(range).expect(200);

    try {
      await expect(
        runImportJob(database, 'ipca', 'scheduled', collect),
      ).resolves.toMatchObject({
        status: 'COMPLETED',
        result: { published: 2 },
      });
      const baseline = (await history()).body;
      expect(baseline.data).toMatchObject([
        { value: '0.42' },
        { value: '0.00' },
      ]);
      const checkpoint = await readIpcaCheckpoint(db);
      expect(checkpoint.runId).toBeTruthy();
      const { lastSuccessfulUpdate, revisionCoverageStart } = baseline;
      expect(lastSuccessfulUpdate).toBeTruthy();
      expect(revisionCoverageStart).toBeTruthy();

      phase = 'outage';
      periodsRequested.length = 0;
      const interrupted = runImportJob(
        database,
        'ipca',
        'scheduled',
        collect,
      ).catch((error: unknown) => error);
      try {
        await Promise.race([
          paused.promise,
          interrupted.then(() => {
            throw new Error('The import did not reach the throttled batch.');
          }),
        ]);
        expect((await history()).body).toEqual(baseline);
        expect(await readIpcaCheckpoint(db)).toEqual(checkpoint);
      } finally {
        resume.resolve();
        await interrupted;
      }
      expect(await interrupted).toMatchObject({ name: 'TimeoutError' });
      expect(periodsRequested).toEqual([january, february, february, february]);
      expect((await history()).body).toEqual(baseline);
      expect(await readIpcaCheckpoint(db)).toEqual(checkpoint);

      const [failedJob] = await db
        .select()
        .from(importRuns)
        .where(
          and(
            eq(importRuns.sourceCode, 'import-worker'),
            eq(importRuns.resourceKey, 'ipca'),
            eq(importRuns.status, 'FAILED'),
          ),
        );
      expect(failedJob).toMatchObject({
        failureCode: 'IMPORT_JOB_FAILED',
        scope: { correlationId: expect.any(String) },
      });
      const [failedProvider] = await db
        .select()
        .from(importRuns)
        .where(
          and(
            eq(importRuns.sourceCode, 'ibge-sidra-1737'),
            eq(importRuns.status, 'FAILED'),
            sql`${importRuns.scope}->>'orchestrationRunId'=${failedJob!.id}`,
          ),
        );
      expect(failedProvider).toMatchObject({
        failureCode: 'IPCA_COLLECTION_FAILED',
        recordsPublished: 0,
      });

      phase = 'recovered';
      periodsRequested.length = 0;
      await expect(
        runManualImport(database, 'ipca', collect, failedJob!.id),
      ).resolves.toMatchObject({
        status: 'COMPLETED',
        result: { read: 2, published: 1, markers: 1 },
      });
      expect(periodsRequested).toEqual([january, february]);
      const [recovery] = await db
        .select()
        .from(importRuns)
        .where(eq(importRuns.retryOfRunId, failedJob!.id));
      expect(recovery).toMatchObject({
        status: 'COMPLETED',
        resourceKey: 'ipca',
      });
      const updated = await readIpcaCheckpoint(db);
      expect(updated.runId).not.toBe(checkpoint.runId);
      const [successfulProvider] = await db
        .select()
        .from(importRuns)
        .where(eq(importRuns.id, updated.runId!));
      expect(successfulProvider).toMatchObject({
        scope: {
          orchestrationRunId: recovery!.id,
          markers: { [february]: '...' },
        },
      });
      const after = (await history()).body;
      expect(after.data[0]).toMatchObject({
        date: '2024-01-01',
        value: '-0.36',
      });
      expect(after.data[1]).toEqual(baseline.data[1]);
      expect(after.revisionCoverageStart).toBe(revisionCoverageStart);
      expect(Date.parse(after.lastSuccessfulUpdate)).toBeGreaterThan(
        Date.parse(lastSuccessfulUpdate),
      );
      const historical = await api
        .get(path)
        .query({ ...range, asOf: baseline.data[0].collectedAt })
        .expect(200);
      expect(historical.body.data).toEqual(baseline.data);
    } finally {
      await close();
    }
  },
  integrationTimeoutMs,
);

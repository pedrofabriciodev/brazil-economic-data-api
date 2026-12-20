import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { expect, it, vi } from 'vitest';
import { createLogger } from '../../src/shared/logging/logger.js';
import { createDatabase } from '../../src/shared/database/client.js';
import { runImportJob } from '../../src/modules/imports/run-import-job.js';
import { importRuns } from '../../src/shared/database/schema.js';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { runManualImport } from '../../src/modules/imports/run-import-job.js';

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  'records competing attempts and releases the session lock after success and failure',
  async () => {
    const target = new URL(url!);
    if (target.pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const schema = 'import_lock_' + randomUUID().replaceAll('-', '');
    const admin = createDatabase(url!);
    target.searchParams.set('options', '-c search_path=' + schema);
    const database = createDatabase(target.href);
    try {
      await admin.db.execute(sql.raw('create schema ' + schema));
      const ddl = await readFile('drizzle/0000_initial_schema.sql', 'utf8');
      await database.db.execute(
        sql.raw(ddl.replaceAll('"public".', '"' + schema + '".')),
      );
      const entered = Promise.withResolvers<void>();
      const release = Promise.withResolvers<void>();
      const run = runImportJob(database, 'ipca', 'scheduled', async () => {
        entered.resolve();
        await release.promise;
      });
      const manual = vi.fn(async () => {});
      try {
        await Promise.race([
          entered.promise,
          run.then(() => {
            throw new Error('Job did not acquire lock.');
          }),
        ]);
        expect(
          await runImportJob(database, 'ipca', 'manual', manual),
        ).toMatchObject({ status: 'SKIPPED' });
        expect(manual).not.toHaveBeenCalled();
      } finally {
        release.resolve();
        await run;
      }
      expect(
        await runImportJob(database, 'ipca', 'startup', manual, new Date(0)),
      ).toMatchObject({ status: 'UP_TO_DATE' });
      const lines: string[] = [];
      const log = createLogger({ write: (message) => lines.push(message) });
      log.level = 'info';
      await expect(
        runImportJob(
          database,
          'ipca',
          'manual',
          async () => {
            throw new Error('provider down');
          },
          undefined,
          log,
        ),
      ).rejects.toThrow('provider down');
      const [started, failed] = lines.map((line) => JSON.parse(line));
      expect(failed).toMatchObject({
        status: 'FAILED',
        job: 'ipca',
        trigger: 'manual',
        correlationId: started.correlationId,
        runId: started.runId,
      });
      expect(lines.join('')).not.toContain('provider down');
      expect(
        await runManualImport(database, 'ipca', manual, failed.runId),
      ).toMatchObject({ status: 'COMPLETED' });
      const [linked] = await database.db
        .select()
        .from(importRuns)
        .where(sql`${importRuns.retryOfRunId}=${failed.runId}`);
      expect(linked).toMatchObject({
        status: 'COMPLETED',
        retryOfRunId: failed.runId,
      });
      await expect(
        runManualImport(database, 'ptax', manual, failed.runId),
      ).rejects.toThrow('same job');
      expect(
        (
          await database.db
            .select({ status: importRuns.status })
            .from(importRuns)
        )
          .map((row) => row.status)
          .sort(),
      ).toEqual(['COMPLETED', 'COMPLETED', 'FAILED', 'SKIPPED']);
      const [abandoned] = await database.db
        .insert(importRuns)
        .values({
          sourceCode: 'import-worker',
          resourceKey: 'ipca',
          scope: { trigger: 'scheduled' },
          status: 'RUNNING',
          startedAt: sql`clock_timestamp()`,
        })
        .returning();
      const [child] = await database.db
        .insert(importRuns)
        .values({
          sourceCode: 'import-worker',
          resourceKey: 'fixture-provider',
          scope: { orchestrationRunId: abandoned!.id },
          status: 'RUNNING',
          startedAt: sql`clock_timestamp()`,
        })
        .returning();
      expect(
        await runImportJob(database, 'ipca', 'startup', manual),
      ).toMatchObject({ status: 'COMPLETED' });
      const recovered = await database.db.select().from(importRuns);
      expect(recovered.find((row) => row.id === child!.id)).toMatchObject({
        status: 'FAILED',
        failureCode: 'INTERRUPTED_JOB',
      });
      expect(
        recovered.find((row) => row.retryOfRunId === abandoned!.id),
      ).toMatchObject({ status: 'COMPLETED' });
      const app = createApp(
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { verify: async () => 'consumer-fixture' },
      );
      await request(app)
        .post('/api/v1/imports/retry')
        .set('X-API-Key', 'beda_' + 'a'.repeat(43))
        .send({ retryOf: failed.runId })
        .expect(404);
    } finally {
      await database.close();
      try {
        await admin.db.execute(
          sql.raw('drop schema if exists ' + schema + ' cascade'),
        );
      } finally {
        await admin.close();
      }
    }
  },
  15000,
);

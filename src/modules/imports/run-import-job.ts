import { and, desc, eq, sql } from 'drizzle-orm';
import type {
  createDatabase,
  DatabaseSession,
} from '../../shared/database/client.js';
import { dataSources, importRuns } from '../../shared/database/schema.js';

export type ImportJob =
  | 'ipca'
  | 'selic-target'
  | 'selic-effective'
  | 'ptax'
  | 'anp-retail'
  | 'anp-statistics';
const keys: Record<ImportJob, number> = {
  ipca: 1,
  'selic-target': 2,
  'selic-effective': 3,
  ptax: 4,
  'anp-retail': 5,
  'anp-statistics': 6,
};
const namespace = 22405730;
const sourceCode = 'import-worker';
async function unlock(session: DatabaseSession, job: ImportJob) {
  const released = await session.execute<{ released: boolean }>(
    sql`select pg_advisory_unlock(${namespace}::int,${keys[job]}::int) as released`,
  );
  if (!released.rows[0]?.released)
    throw new Error('Import advisory lock could not be confirmed released.');
}
export async function runImportJob(
  db: Pick<ReturnType<typeof createDatabase>, 'withSession'>,
  resourceKey: ImportJob,
  trigger: 'manual' | 'scheduled' | 'startup',
  work: (
    session: DatabaseSession,
    lastWorkerSuccess: Date | null,
  ) => Promise<unknown>,
  dueSince?: Date,
) {
  return db.withSession(async (session) => {
    const lock = await session.execute<{ locked: boolean }>(
      sql`select pg_try_advisory_lock(${namespace}::int,${keys[resourceKey]}::int) as locked`,
    );
    const locked = lock.rows[0]?.locked;
    try {
      await session
        .insert(dataSources)
        .values({
          code: sourceCode,
          institution: 'Brazil Economic Data API',
          resourceName: 'Import coordination',
          referenceUrl:
            'https://github.com/pedrofabriciodev/brazil-economic-data-api',
          retrievalUrl:
            'https://github.com/pedrofabriciodev/brazil-economic-data-api',
          attribution: 'Brazil Economic Data API worker',
        })
        .onConflictDoNothing();
      if (!locked) {
        await session.insert(importRuns).values({
          sourceCode,
          resourceKey,
          scope: { trigger, reason: 'LOCK_BUSY' },
          status: 'SKIPPED',
          finishedAt: sql`clock_timestamp()`,
        });
        return { status: 'SKIPPED' };
      }
      const identity = and(
        eq(importRuns.sourceCode, sourceCode),
        eq(importRuns.resourceKey, resourceKey),
      );
      await session
        .update(importRuns)
        .set({
          status: 'FAILED',
          finishedAt: sql`clock_timestamp()`,
          failureCode: 'INTERRUPTED_JOB',
          failureMessage: 'Previous job stopped before recording its result.',
        })
        .where(and(identity, eq(importRuns.status, 'RUNNING')));
      const [last] = await session
        .select({ finishedAt: importRuns.finishedAt })
        .from(importRuns)
        .where(
          and(
            identity,
            eq(importRuns.status, 'COMPLETED'),
            sql`${importRuns.scope}->>'trigger' in ('scheduled','startup')`,
          ),
        )
        .orderBy(desc(importRuns.finishedAt))
        .limit(1);
      if (dueSince && last?.finishedAt && last.finishedAt >= dueSince)
        return { status: 'UP_TO_DATE' };
      const [run] = await session
        .insert(importRuns)
        .values({
          sourceCode,
          resourceKey,
          scope: { trigger },
          status: 'RUNNING',
          startedAt: sql`clock_timestamp()`,
        })
        .returning({ id: importRuns.id });
      try {
        const result = await work(session, last?.finishedAt ?? null);
        await session
          .update(importRuns)
          .set({ status: 'COMPLETED', finishedAt: sql`clock_timestamp()` })
          .where(eq(importRuns.id, run!.id));
        return { status: 'COMPLETED', result };
      } catch (error) {
        await session
          .update(importRuns)
          .set({
            status: 'FAILED',
            finishedAt: sql`clock_timestamp()`,
            failureCode: 'IMPORT_JOB_FAILED',
            failureMessage:
              'Import job failed. Inspect provider import records.',
          })
          .where(eq(importRuns.id, run!.id));
        throw error;
      }
    } finally {
      if (locked) await unlock(session, resourceKey);
    }
  });
}

import { and, desc, eq, sql } from 'drizzle-orm';
import { randomUUID } from 'node:crypto';
import { logger, withCorrelation } from '../../shared/logging/logger.js';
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
  log = logger,
) {
  const correlationId = randomUUID();
  const scope = {
    trigger,
    scheduledFor: dueSince?.toISOString(),
    correlationId,
  };
  const started = performance.now();
  let runId: string | undefined;
  const outcome = await withCorrelation(
    correlationId,
    () =>
      db.withSession(async (session) => {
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
              scope: { ...scope, reason: 'LOCK_BUSY' },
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
              failureMessage:
                'Previous job stopped before recording its result.',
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
              scope,
              status: 'RUNNING',
              startedAt: sql`clock_timestamp()`,
            })
            .returning({ id: importRuns.id });
          runId = run?.id;
          log.info({
            event: 'import.started',
            job: resourceKey,
            runId,
            trigger,
            scheduledFor: scope.scheduledFor,
          });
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
      }),
    log,
  ).catch((error) => {
    log.error({
      event: 'import.finished',
      job: resourceKey,
      runId,
      ...scope,
      status: 'FAILED',
      durationMs: Math.round(performance.now() - started),
    });
    throw error;
  });
  const result = 'result' in outcome ? outcome.result : undefined;
  const counts =
    result && typeof result === 'object'
      ? Object.fromEntries(
          Object.entries(result).filter(
            ([field, value]) =>
              ['read', 'published', 'markers', 'bulletins'].includes(field) &&
              typeof value === 'number' &&
              Number.isSafeInteger(value),
          ),
        )
      : {};
  log.info({
    event: 'import.finished',
    job: resourceKey,
    runId,
    ...scope,
    status: outcome.status,
    ...counts,
    durationMs: Math.round(performance.now() - started),
  });
  return outcome;
}

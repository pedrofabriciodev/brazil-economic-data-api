import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { withImportRun } from './import-context.js';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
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
export function runManualImport(
  db: Parameters<typeof runImportJob>[0],
  job: ImportJob,
  work: Parameters<typeof runImportJob>[3],
  retryOf?: string,
) {
  return runImportJob(
    db,
    job,
    'manual',
    work,
    undefined,
    logger,
    z.uuid().optional().parse(retryOf),
  );
}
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
  retryOf?: string,
) {
  const correlationId = randomUUID();
  const scope = {
    trigger,
    scheduledFor: dueSince?.toISOString(),
    correlationId,
  };
  const started = performance.now();
  let runId: string | undefined;
  let retryOfRunId: string | undefined;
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
          const interrupted = await session
            .update(importRuns)
            .set({
              status: 'FAILED',
              finishedAt: sql`clock_timestamp()`,
              failureCode: 'INTERRUPTED_JOB',
              failureMessage:
                'Previous job stopped before recording its result.',
            })
            .where(and(identity, eq(importRuns.status, 'RUNNING')))
            .returning({ id: importRuns.id });
          if (interrupted.length) {
            await session
              .update(importRuns)
              .set({
                status: 'FAILED',
                finishedAt: sql`clock_timestamp()`,
                failureCode: 'INTERRUPTED_JOB',
                failureMessage:
                  'The owning import job stopped before recording its result.',
              })
              .where(
                and(
                  eq(importRuns.status, 'RUNNING'),
                  inArray(
                    sql<string>`${importRuns.scope}->>'orchestrationRunId'`,
                    interrupted.map((row) => row.id),
                  ),
                ),
              );
          }
          if (retryOf) {
            const [original] = await session
              .select({ id: importRuns.id })
              .from(importRuns)
              .where(
                and(
                  identity,
                  eq(importRuns.id, retryOf),
                  eq(importRuns.status, 'FAILED'),
                ),
              );
            if (!original)
              throw new Error(
                'Retry must reference a failed orchestration attempt for the same job.',
              );
            retryOfRunId = original.id;
          } else if (trigger !== 'manual') {
            const [previous] = await session
              .select({ id: importRuns.id, status: importRuns.status })
              .from(importRuns)
              .where(
                and(
                  identity,
                  inArray(importRuns.status, ['FAILED', 'COMPLETED']),
                  sql`${importRuns.scope}->>'trigger' in ('scheduled','startup')`,
                ),
              )
              .orderBy(desc(importRuns.startedAt), desc(importRuns.id))
              .limit(1);
            if (previous?.status === 'FAILED') retryOfRunId = previous.id;
          }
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
              retryOfRunId,
              status: 'RUNNING',
              startedAt: sql`clock_timestamp()`,
            })
            .returning({ id: importRuns.id });
          runId = run?.id;
          log.info({
            event: 'import.started',
            job: resourceKey,
            runId,
            retryOfRunId,
            trigger,
            scheduledFor: scope.scheduledFor,
          });
          try {
            const result = await withImportRun(run!.id, () =>
              work(session, last?.finishedAt ?? null),
            );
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
      retryOfRunId,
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
    retryOfRunId,
    ...scope,
    status: outcome.status,
    ...counts,
    durationMs: Math.round(performance.now() - started),
  });
  return outcome;
}

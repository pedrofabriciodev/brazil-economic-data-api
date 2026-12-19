import { and, desc, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../../../shared/database/client.js';
import {
  importCheckpoints,
  importRuns,
  indicatorSeries,
  observations,
  observationRevisions,
} from '../../../../shared/database/schema.js';
import type { fetchIpcaObservations } from '../adapters/ibge-ipca-client.js';

type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
type Reading = Awaited<ReturnType<typeof fetchIpcaObservations>>[number] & {
  sourceModifiedOn: string;
};
const source = 'ibge-sidra-1737';
const series = 'ipca-monthly';
const cursorSchema = z.object({ dates: z.record(z.string(), z.iso.date()) });
const checkpointKey = and(
  eq(importCheckpoints.sourceCode, source),
  eq(importCheckpoints.resourceKey, series),
);

export async function readIpcaCheckpoint(db: Pick<Database, 'select'>) {
  const [row] = await db.select().from(importCheckpoints).where(checkpointKey);
  return {
    runId: row?.lastSuccessfulRunId,
    dates: new Map(
      Object.entries(row ? cursorSchema.parse(row.cursor).dates : {}),
    ),
  };
}

async function publishValue(
  tx: Transaction,
  runId: string,
  reading: Reading & { kind: 'numeric' },
  collectedAt: string,
) {
  const start =
    reading.periodId.slice(0, 4) + '-' + reading.periodId.slice(4) + '-01';
  const end = sql`(${start}::date + interval '1 month - 1 day')::date`;
  const dimensions = { territorialLevel: 'N1', locationId: '1' };
  await tx
    .insert(observations)
    .values({
      seriesCode: series,
      periodStart: start,
      periodEnd: end,
      dimensions,
    })
    .onConflictDoNothing();
  const [observation] = await tx
    .select({ id: observations.id })
    .from(observations)
    .where(
      and(
        eq(observations.seriesCode, series),
        eq(observations.periodStart, start),
        eq(observations.periodEnd, end),
        eq(observations.dimensions, dimensions),
      ),
    )
    .for('update');
  if (!observation)
    throw new Error('Missing IPCA observation after insertion.');
  const [latest] = await tx
    .select({
      number: observationRevisions.revisionNumber,
      unchanged: sql<boolean>`${observationRevisions.value} = ${reading.value}::numeric`,
    })
    .from(observationRevisions)
    .where(eq(observationRevisions.observationId, observation.id))
    .orderBy(desc(observationRevisions.revisionNumber))
    .limit(1);
  if (latest?.unchanged) return 0;
  await tx.insert(observationRevisions).values({
    observationId: observation.id,
    revisionNumber: (latest?.number ?? 0) + 1,
    value: reading.value,
    collectedAt,
    sourceModifiedOn: reading.sourceModifiedOn,
    importRunId: runId,
  });
  return 1;
}

export async function publishIpcaRun(
  db: Database,
  runId: string,
  checkpoint: Awaited<ReturnType<typeof readIpcaCheckpoint>>,
  readings: Reading[],
) {
  return db.transaction(async (tx) => {
    // Serialize publication, including the first import when no checkpoint row exists.
    await tx
      .select({ code: indicatorSeries.code })
      .from(indicatorSeries)
      .where(eq(indicatorSeries.code, series))
      .for('update');
    if ((await readIpcaCheckpoint(tx)).runId !== checkpoint.runId) {
      throw new Error(
        'IPCA checkpoint changed during collection. Retry with the latest checkpoint.',
      );
    }
    const clock = await tx.execute<{ at: string }>(
      sql`select clock_timestamp()::text as at`,
    );
    const collectedAt = clock.rows[0]!.at;
    const dates = new Map(checkpoint.dates);
    const markers: Record<string, string> = {};
    let published = 0;
    for (const reading of readings) {
      if (reading.kind === 'numeric')
        published += await publishValue(tx, runId, reading, collectedAt);
      else markers[reading.periodId] = reading.raw;
      dates.set(reading.periodId, reading.sourceModifiedOn);
    }
    const rejected = Object.keys(markers).length;
    const [completed] = await tx
      .update(importRuns)
      .set({
        status: 'COMPLETED',
        recordsRead: readings.length,
        recordsPublished: published,
        recordsRejected: rejected,
        finishedAt: sql`clock_timestamp()`,
        scope: sql`${importRuns.scope} || ${JSON.stringify({ markers })}::jsonb`,
      })
      .where(
        and(
          eq(importRuns.id, runId),
          eq(importRuns.status, 'RUNNING'),
          eq(importRuns.resourceKey, series),
          eq(importRuns.sourceCode, source),
        ),
      )
      .returning({ id: importRuns.id });
    if (!completed) throw new Error('Expected a running IPCA import.');
    const progress = {
      lastSuccessfulRunId: runId,
      cursor: { dates: Object.fromEntries(dates) },
    };
    await tx
      .insert(importCheckpoints)
      .values({ sourceCode: source, resourceKey: series, ...progress })
      .onConflictDoUpdate({
        target: [importCheckpoints.sourceCode, importCheckpoints.resourceKey],
        set: progress,
      });
    return { runId, read: readings.length, published, markers: rejected };
  });
}

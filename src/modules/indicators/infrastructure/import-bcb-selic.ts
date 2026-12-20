import { importScope } from '../../imports/import-context.js';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../../shared/database/client.js';
import {
  dataSources,
  importCheckpoints,
  importRuns,
  indicatorSeries,
} from '../../../shared/database/schema.js';
import {
  offsetDay,
  currentSelicDate,
  selicSeries,
  selicWindows,
  type SelicSeries,
} from '../application/selic-series.js';
import {
  fetchSelicObservations,
  SgsSourceError,
} from './adapters/bcb-selic-client.js';

const source = 'bcb-sgs';
const licenseUrl = 'https://opendatacommons.org/licenses/odbl/1-0/';

export async function importSelic(
  db: Database,
  series: SelicSeries,
  end: string,
  options: { overlapDays?: number; reconcile?: boolean } = {},
  fetchFn: typeof fetch = fetch,
) {
  z.iso.date().parse(end);
  if (end > currentSelicDate())
    throw new Error('End date must not be in the future.');
  const overlapDays = z
    .number()
    .int()
    .min(1)
    .max(3650)
    .parse(options.overlapDays ?? 30);
  const def = selicSeries[series];
  if (end < def.firstDate)
    throw new Error('End date precedes the start of the SGS series.');
  const key = { sourceCode: source, resourceKey: series };
  const whereKey = and(
    eq(importCheckpoints.sourceCode, source),
    eq(importCheckpoints.resourceKey, series),
  );
  const [prior] = await db.select().from(importCheckpoints).where(whereKey);
  const through = prior
    ? z.object({ through: z.iso.date() }).parse(prior.cursor).through
    : undefined;
  if (through && through > end)
    throw new Error('End date precedes the successful checkpoint.');
  const overlapStart =
    through && !options.reconcile
      ? offsetDay(through, 1 - overlapDays)
      : def.firstDate;
  const start = overlapStart < def.firstDate ? def.firstDate : overlapStart;
  const runId = await db.transaction(async (tx) => {
    await tx
      .insert(dataSources)
      .values({
        code: source,
        institution: 'Banco Central do Brasil',
        resourceName: 'Sistema Gerenciador de Séries Temporais',
        referenceUrl: 'https://dadosabertos.bcb.gov.br/',
        retrievalUrl: 'https://api.bcb.gov.br/dados/serie/',
        attribution: `Banco Central do Brasil (SGS), ODbL 1.0: ${licenseUrl}`,
      })
      .onConflictDoNothing();
    await tx
      .insert(indicatorSeries)
      .values({
        code: series,
        sourceCode: source,
        name: def.name,
        definition: def.definition,
        frequency: 'daily',
        unit: '% per year',
        geographicScope: 'Brazil',
        sourceMetadata: { seriesId: String(def.id), licenseUrl },
      })
      .onConflictDoNothing();
    const [run] = await tx
      .insert(importRuns)
      .values({
        ...key,
        scope: {
          ...importScope(),
          start,
          end,
          overlapDays,
          reconcile: options.reconcile ?? false,
        },
        status: 'RUNNING',
        startedAt: sql`clock_timestamp()`,
      })
      .returning({ id: importRuns.id });
    if (!run) throw new Error('Missing Selic run ID.');
    return run.id;
  });

  try {
    const rows: { date: string; value: string }[] = [];
    for (const window of selicWindows(start, end)) {
      rows.push(
        ...(await fetchSelicObservations(
          series,
          window.start,
          window.end,
          fetchFn,
        )),
      );
    }
    return await db.transaction(async (tx) => {
      await tx
        .select({ code: indicatorSeries.code })
        .from(indicatorSeries)
        .where(eq(indicatorSeries.code, series))
        .for('update');
      const [current] = await tx
        .select()
        .from(importCheckpoints)
        .where(whereKey);
      if (current?.lastSuccessfulRunId !== prior?.lastSuccessfulRunId)
        throw new Error('SGS checkpoint changed during collection; retry.');
      // Bulk operations keep multi-decade backfills to two writes per series.
      const incoming = sql`jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) as s(date date, value numeric)`;
      await tx.execute(sql`insert into observations (series_code, period_start, period_end, dimensions)
        select ${series}, s.date, s.date, '{}'::jsonb from ${incoming}
        on conflict (series_code, period_start, period_end, dimensions) do nothing`);
      const revisions =
        await tx.execute(sql`insert into observation_revisions (observation_id, revision_number, import_run_id, value, collected_at)
        select o.id, coalesce(previous.revision_number,0)+1, ${runId}, s.value, statement_timestamp()
        from ${incoming}
        join observations o on o.series_code=${series} and o.period_start=s.date and o.period_end=s.date and o.dimensions='{}'::jsonb
        left join lateral (select r.revision_number,r.value from observation_revisions r where r.observation_id=o.id order by r.revision_number desc limit 1) previous on true
        where previous.value is distinct from s.value`);
      const published = revisions.rowCount ?? 0;
      const progress = { lastSuccessfulRunId: runId, cursor: { through: end } };
      await tx
        .update(importRuns)
        .set({
          status: 'COMPLETED',
          recordsRead: rows.length,
          recordsPublished: published,
          finishedAt: sql`clock_timestamp()`,
        })
        .where(eq(importRuns.id, runId));
      await tx
        .insert(importCheckpoints)
        .values({ ...key, ...progress })
        .onConflictDoUpdate({
          target: [importCheckpoints.sourceCode, importCheckpoints.resourceKey],
          set: progress,
        });
      return { series, runId, start, end, read: rows.length, published };
    });
  } catch (cause) {
    try {
      await db
        .update(importRuns)
        .set({
          status: 'FAILED',
          failureCode:
            cause instanceof SgsSourceError ? cause.code : 'SGS_IMPORT_FAILED',
          failureMessage:
            cause instanceof SgsSourceError
              ? cause.message
              : 'SGS collection or publication failed.',
          finishedAt: sql`clock_timestamp()`,
        })
        .where(and(eq(importRuns.id, runId), eq(importRuns.status, 'RUNNING')));
    } catch (recordingError) {
      throw new AggregateError(
        [cause, recordingError],
        'Could not record the SGS failure.',
        { cause: recordingError },
      );
    }
    throw cause;
  }
}

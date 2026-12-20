import { importScope } from '../../imports/import-context.js';
import { and, eq, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Database } from '../../../shared/database/client.js';
import {
  dataSources,
  importCheckpoints,
  importRuns,
} from '../../../shared/database/schema.js';
import {
  currentBrazilDate,
  offsetDay,
} from '../../../shared/dates/calendar.js';
import { firstRealDate, mergePtaxQuotes } from '../application/ptax-history.js';
import { fetchPtaxPeriod } from './adapters/bcb-ptax-client.js';

const key = { sourceCode: 'bcb-ptax', resourceKey: 'usd-brl' };
const resource = and(
  eq(importCheckpoints.sourceCode, key.sourceCode),
  eq(importCheckpoints.resourceKey, key.resourceKey),
);

export async function importPtax(
  db: Database,
  end = currentBrazilDate(),
  { overlapDays = 30, reconcile = false } = {},
  fetchFn: typeof fetch = fetch,
) {
  z.iso.date().parse(end);
  z.number().int().min(1).max(3650).parse(overlapDays);
  if (end < firstRealDate || end > currentBrazilDate())
    throw new Error('Invalid PTAX import end date.');
  const [prior] = await db.select().from(importCheckpoints).where(resource);
  const through = prior
    ? z.object({ through: z.iso.date() }).parse(prior.cursor).through
    : undefined;
  if (through && end < through)
    throw new Error('End precedes the PTAX checkpoint.');
  const candidate =
    through && !reconcile ? offsetDay(through, 1 - overlapDays) : firstRealDate;
  const start = candidate < firstRealDate ? firstRealDate : candidate;
  const runId = await db.transaction(async (tx) => {
    await tx
      .insert(dataSources)
      .values({
        code: key.sourceCode,
        institution: 'Banco Central do Brasil',
        resourceName: 'PTAX USD/BRL',
        referenceUrl:
          'https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios',
        retrievalUrl:
          'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/',
        attribution:
          'Banco Central do Brasil (PTAX), ODbL 1.0: https://opendatacommons.org/licenses/odbl/1-0/',
      })
      .onConflictDoNothing();
    const [run] = await tx
      .insert(importRuns)
      .values({
        ...key,
        scope: { ...importScope(), start, end, reconcile, overlapDays },
        status: 'RUNNING',
        startedAt: sql`clock_timestamp()`,
      })
      .returning({ id: importRuns.id });
    if (!run) throw new Error('Missing PTAX run id.');
    return run.id;
  });
  try {
    const quotes: ReturnType<typeof mergePtaxQuotes> = [];
    let read = 0;
    for (let from = start; from <= end;) {
      const last = offsetDay(from, 364);
      const to = last > end ? end : last;
      const bulletins = await fetchPtaxPeriod(from, to, 'bulletins', fetchFn);
      const closings = await fetchPtaxPeriod(from, to, 'closing', fetchFn);
      if (!closings.length && Date.parse(to) - Date.parse(from) >= 7 * 86400000)
        throw new Error('Unexpected empty PTAX closing interval.');
      read += bulletins.length + closings.length;
      quotes.push(...mergePtaxQuotes(bulletins, closings));
      from = offsetDay(to, 1);
    }
    return await db.transaction(async (tx) => {
      await tx
        .select({ code: dataSources.code })
        .from(dataSources)
        .where(eq(dataSources.code, key.sourceCode))
        .for('update');
      const [current] = await tx
        .select()
        .from(importCheckpoints)
        .where(resource);
      if (current?.lastSuccessfulRunId !== prior?.lastSuccessfulRunId)
        throw new Error(
          'PTAX checkpoint changed. Retry from current progress.',
        );
      const clock = await tx.execute<{ at: string }>(
        sql`select clock_timestamp()::text as at`,
      );
      const at = clock.rows[0]!.at;
      let published = 0;
      for (let i = 0; i < quotes.length; i += 1000) {
        const batch = JSON.stringify(quotes.slice(i, i + 1000));
        const insert = await tx.execute(sql`
          insert into ptax_quote_revisions(time_key,type_key,revision,quoted_at,bulletin_type,buy,sell,collected_at,import_run_id)
          select q."timeKey",q."typeKey",coalesce(p.revision,0)+1,q."quotedAt",q."bulletinType",q.buy,q.sell,${at}::timestamptz,${runId}
          from jsonb_to_recordset(${batch}::jsonb) as q("timeKey" text,"typeKey" text,"quotedAt" text,"bulletinType" text,buy numeric,sell numeric)
          left join lateral (select r.revision,r.buy,r.sell,r.bulletin_type from ptax_quote_revisions r
            where r.time_key=q."timeKey" and r.type_key=q."typeKey" order by r.revision desc limit 1) p on true
          where (p.buy,p.sell,p.bulletin_type) is distinct from (q.buy,q.sell,q."bulletinType")`);
        published += insert.rowCount ?? 0;
      }
      await tx
        .update(importRuns)
        .set({
          status: 'COMPLETED',
          finishedAt: sql`clock_timestamp()`,
          recordsRead: read,
          recordsPublished: published,
        })
        .where(eq(importRuns.id, runId));
      const progress = { lastSuccessfulRunId: runId, cursor: { through: end } };
      await tx
        .insert(importCheckpoints)
        .values({ ...key, ...progress })
        .onConflictDoUpdate({
          target: [importCheckpoints.sourceCode, importCheckpoints.resourceKey],
          set: progress,
        });
      return { runId, start, end, read, bulletins: quotes.length, published };
    });
  } catch (cause) {
    try {
      await db
        .update(importRuns)
        .set({
          status: 'FAILED',
          failureCode: 'PTAX_IMPORT_FAILED',
          failureMessage: 'PTAX collection or publication failed.',
          finishedAt: sql`clock_timestamp()`,
        })
        .where(and(eq(importRuns.id, runId), eq(importRuns.status, 'RUNNING')));
    } catch (recordingError) {
      throw new AggregateError(
        [cause, recordingError],
        'Could not record PTAX failure.',
        { cause: recordingError },
      );
    }
    throw cause;
  }
}

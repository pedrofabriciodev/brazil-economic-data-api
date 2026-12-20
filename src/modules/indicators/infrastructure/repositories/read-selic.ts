import { sql } from 'drizzle-orm';
import type { createDatabase } from '../../../../shared/database/client.js';
import type {
  IndicatorReader,
  SelicObservation,
} from '../../application/read-selic.js';

export function createSelicReader(
  db: Pick<ReturnType<typeof createDatabase>['db'], 'execute'>,
): IndicatorReader {
  return async (series, query) => {
    const source = series === 'ipca-monthly' ? 'ibge-sidra-1737' : 'bcb-sgs';
    const dimensions =
      series === 'ipca-monthly'
        ? { territorialLevel: 'N1', locationId: '1' }
        : {};
    const periodEnd =
      series === 'ipca-monthly'
        ? sql`(o.period_start+interval '1 month - 1 day')::date`
        : sql`o.period_start`;
    const identity = sql`o.series_code=${series} and o.dimensions=${JSON.stringify(dimensions)}::jsonb and o.period_end=${periodEnd}`;
    const limit = query.from ? (query.limit ?? 100) : 1;
    const cutoff =
      query.asOf?.length === 10
        ? sql`r.collected_at < ((${query.asOf}::date + 1)::timestamp at time zone 'UTC')`
        : query.asOf
          ? sql`r.collected_at <= ${query.asOf}::timestamptz`
          : sql`true`;
    const result = await db.execute<{
      data: SelicObservation[];
      updated: string | null;
      coverage: string | null;
    }>(sql`
      with page as (
      select o.period_start::text as date, visible.value::text as value, visible.collected_at as "collectedAt"
      from observations o
      join lateral (select r.value,r.collected_at from observation_revisions r where r.observation_id=o.id and ${cutoff}
        order by r.collected_at desc,r.revision_number desc limit 1) visible on true
      where ${identity}
      ${query.from ? sql`and o.period_start between ${query.from}::date and ${query.to}::date` : sql``}
      ${query.after ? sql`and o.period_start > ${query.after}::date` : sql``}
      order by o.period_start ${query.from ? sql`asc` : sql`desc`} limit ${query.from ? limit + 1 : 1})
      select coalesce((select jsonb_agg(to_jsonb(page) order by date) from page),'[]'::jsonb) as data,
      (select to_jsonb(r.finished_at) from import_checkpoints c join import_runs r on r.id=c.last_successful_run_id where c.source_code=${source} and c.resource_key=${series}) as updated,
      (select to_jsonb(min(r.collected_at)) from observation_revisions r join observations o on o.id=r.observation_id where ${identity}) as coverage`);
    const row = result.rows[0]!;
    const data = row.data.slice(0, limit);
    return {
      data,
      nextAfter: row.data.length > limit ? data.at(-1)!.date : null,
      lastSuccessfulUpdate: row.updated,
      revisionCoverageStart: row.coverage,
    };
  };
}

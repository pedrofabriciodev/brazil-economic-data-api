import { sql } from 'drizzle-orm';
import type { createDatabase } from '../../../shared/database/client.js';
import type { PtaxQuery } from '../application/read-ptax.js';

export function createPtaxReader(
  db: Pick<ReturnType<typeof createDatabase>['db'], 'execute'>,
) {
  return async (q: PtaxQuery) => {
    const filters = [sql`true`];
    if (q.date || q.from) filters.push(sql`time_key >= ${q.date ?? q.from}`);
    if (q.date || q.to)
      filters.push(
        sql`time_key < to_char(${q.date ?? q.to}::date + 1,'YYYY-MM-DD')`,
      );
    if (q.after)
      filters.push(sql`time_key >= to_char(${q.after}::date + 1,'YYYY-MM-DD')`);
    if (q.view === 'closing') filters.push(sql`type_key='closing'`);
    if (q.asOf)
      filters.push(
        q.asOf.length === 10
          ? sql`collected_at < ((${q.asOf}::date+1)::timestamp at time zone 'UTC')`
          : sql`collected_at <= ${q.asOf}::timestamptz`,
      );
    const range = Boolean(q.from);
    const limit = q.limit ?? 100;
    const order =
      q.date || range
        ? sql`time_key, type_key`
        : sql`time_key desc,(type_key='closing') desc,type_key`;
    const page = range
      ? sql`limit ${limit + 1}`
      : q.date
        ? sql``
        : sql`limit 1`;
    const result = await db.execute<{
      quotedAt: string;
      bulletinType: string;
      buy: string;
      sell: string;
      collectedAt: string;
    }>(sql`
      with visible as (
        select distinct on (time_key,type_key) *
        from ptax_quote_revisions where ${sql.join(filters, sql` and `)}
        order by time_key,type_key,revision desc
      )
      select quoted_at as "quotedAt",bulletin_type as "bulletinType",buy::text,sell::text,
        to_char(collected_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as "collectedAt"
      from visible order by ${order} ${page}`);
    const more = range && result.rows.length > limit;
    const data = more ? result.rows.slice(0, limit) : result.rows;
    return {
      data,
      nextAfter: more ? data.at(-1)!.quotedAt.slice(0, 10) : null,
    };
  };
}

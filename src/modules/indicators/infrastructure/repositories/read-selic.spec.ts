import { type SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { expect, it, vi } from 'vitest';
import { createSelicReader } from './read-selic.js';

const cases = [
  [
    '2024-04-01',
    /r\.collected_at < \(\(\$\d+::date \+ 1\)::timestamp at time zone 'UTC'\)/,
  ],
  ['2024-04-01T10:00:00-03:00', /r\.collected_at <= \$\d+::timestamptz/],
] as const;

it.each(cases)(
  'applies %s inside revision selection before ranking the visible revisions',
  async (asOf, predicate) => {
    const execute = vi.fn().mockResolvedValue({
      rows: [
        { data: [], updated: null, coverage: '2024-04-02T00:00:00+00:00' },
      ],
    });
    const result = await createSelicReader({ execute })('ipca-monthly', {
      asOf,
    });
    const statement: SQL = execute.mock.calls[0]![0];
    const query = new PgDialect().sqlToQuery(statement);
    const selection = query.sql.match(
      /join lateral \(([\s\S]*?)\) visible on true/,
    )?.[1];
    expect(selection).toMatch(predicate);
    expect(selection).toMatch(
      /order by r.collected_at desc,r.revision_number desc limit 1$/,
    );
    expect(selection!.search(predicate)).toBeLessThan(
      selection!.indexOf('order by'),
    );
    expect(query.params).toContain(asOf);
    expect(result).toEqual({
      data: [],
      nextAfter: null,
      lastSuccessfulUpdate: null,
      revisionCoverageStart: '2024-04-02T00:00:00+00:00',
    });
  },
);

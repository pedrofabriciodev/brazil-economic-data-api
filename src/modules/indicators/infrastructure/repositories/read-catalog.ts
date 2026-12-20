import { asc, eq } from 'drizzle-orm';
import type { Database } from '../../../../shared/database/client.js';
import {
  indicatorSeries as series,
  dataSources as sources,
} from '../../../../shared/database/schema.js';

export function createCatalogReader(db: Pick<Database, 'select'>) {
  return async () => {
    const rows = await db
      .select({
        code: series.code,
        name: series.name,
        definition: series.definition,
        frequency: series.frequency,
        unit: series.unit,
        geographicScope: series.geographicScope,
        source: {
          code: sources.code,
          institution: sources.institution,
          attribution: sources.attribution,
          referenceUrl: sources.referenceUrl,
        },
        sourceMetadata: series.sourceMetadata,
      })
      .from(series)
      .innerJoin(sources, eq(series.sourceCode, sources.code))
      .orderBy(asc(series.code));
    return rows.map((row) => ({
      ...row,
      supportedFilters: [
        'selic-target',
        'selic-effective',
        'ipca-monthly',
      ].includes(row.code)
        ? ['from', 'to', 'asOf', 'after', 'limit']
        : [],
    }));
  };
}

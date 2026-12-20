import type { SelicSeries } from './selic-series.js';
export interface SelicFilters {
  from?: string | undefined;
  to?: string | undefined;
  after?: string | undefined;
  limit?: number | undefined;
  asOf?: string | undefined;
}
export interface SelicObservation {
  date: string;
  value: string;
  collectedAt: string;
}
export type SelicReader = (
  series: SelicSeries,
  query: SelicFilters,
) => Promise<{
  data: SelicObservation[];
  nextAfter: string | null;
  lastSuccessfulUpdate: string | null;
  revisionCoverageStart: string | null;
}>;
export type IndicatorReader = (
  series: SelicSeries | 'ipca-monthly',
  query: SelicFilters,
) => ReturnType<SelicReader>;

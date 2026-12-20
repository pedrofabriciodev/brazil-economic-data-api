import {
  ApiError,
  databaseUnavailable,
} from '../../../shared/http/api-errors.js';
import { Router } from 'express';
import { z } from 'zod';
import { indicatorObservationsResponse } from '../../../shared/http/public-responses.js';
import { selicSeries } from '../application/selic-series.js';
import type { SelicReader } from '../application/read-selic.js';
import type { IndicatorReader } from '../application/read-selic.js';

export const indicatorFilters = z
  .strictObject({
    from: z.iso.date().optional().meta({
      example: '2024-01-01',
      description: 'Inclusive lower reference date.',
    }),
    to: z.iso.date().optional().meta({
      example: '2024-03-01',
      description: 'Inclusive upper reference date.',
    }),
    after: z.iso
      .date()
      .optional()
      .describe('Exclusive cursor returned as nextAfter.'),
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(366))
      .optional()
      .describe('Page size from 1 to 366. Defaults to 100 for a range.'),
    asOf: z.union([z.iso.date(), z.iso.datetime({ offset: true })]).optional(),
  })
  .refine((q) => {
    if (!q.from || !q.to) return !q.from && !q.to && !q.after && !q.limit;
    return (
      q.from <= q.to &&
      (Date.parse(q.to) - Date.parse(q.from)) / 86_400_000 <= 3659 &&
      (!q.after || (q.after >= q.from && q.after <= q.to))
    );
  });

export function selicRoutes(read?: SelicReader, readIpca?: IndicatorReader) {
  const router = Router();
  router.get('/:series/observations', async (req, res) => {
    const series = req.params.series;
    if (
      series !== 'selic-target' &&
      series !== 'selic-effective' &&
      series !== 'ipca-monthly'
    ) {
      throw new ApiError('UNKNOWN_SERIES', 'Unknown indicator series.');
    }
    const parsed = indicatorFilters.safeParse(req.query);
    const monthAligned =
      parsed.success &&
      [parsed.data.from, parsed.data.to, parsed.data.after].every(
        (date) => !date || date.endsWith('-01'),
      );
    if (!parsed.success || (series === 'ipca-monthly' && !monthAligned)) {
      throw new ApiError(
        'INVALID_QUERY',
        series === 'ipca-monthly'
          ? 'Use first-of-month from/to dates (up to 3660 days), optional first-of-month after, limit (1–366) and asOf.'
          : 'Use inclusive from/to dates (up to 3660 days), optional after, limit (1–366) and asOf.',
      );
    }
    if (series === 'ipca-monthly') {
      if (!readIpca) throw databaseUnavailable();
      res.json(
        indicatorObservationsResponse.parse({
          series,
          unit: '%',
          source: 'IBGE (SIDRA)',
          sourceTable: 1737,
          sourceVariable: 63,
          ...(await readIpca(series, parsed.data)),
        }),
      );
      return;
    }
    if (!read) throw databaseUnavailable();
    const result = await read(series, parsed.data);
    res.json(
      indicatorObservationsResponse.parse({
        series,
        unit: '% per year',
        source: 'Banco Central do Brasil (SGS)',
        sourceSeries: selicSeries[series].id,
        license: 'https://opendatacommons.org/licenses/odbl/1-0/',
        ...result,
      }),
    );
  });
  return router;
}

import { Router } from 'express';
import { z } from 'zod';
import { selicSeries } from '../application/selic-series.js';
import type { SelicReader } from '../application/read-selic.js';
import type { IndicatorReader } from '../application/read-selic.js';

const filters = z
  .strictObject({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    after: z.iso.date().optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(366))
      .optional(),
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
      res.status(404).json({
        error: {
          code: 'UNKNOWN_SERIES',
          message: 'Unknown indicator series.',
        },
      });
      return;
    }
    const parsed = filters.safeParse(req.query);
    const monthAligned =
      parsed.success &&
      [parsed.data.from, parsed.data.to, parsed.data.after].every(
        (date) => !date || date.endsWith('-01'),
      );
    if (!parsed.success || (series === 'ipca-monthly' && !monthAligned)) {
      res.status(400).json({
        error: {
          code: 'INVALID_QUERY',
          message:
            series === 'ipca-monthly'
              ? 'Use first-of-month from/to dates (up to 3660 days), optional first-of-month after, limit (1–366) and asOf.'
              : 'Use inclusive from/to dates (up to 3660 days), optional after, limit (1–366) and asOf.',
        },
      });
      return;
    }
    try {
      if (series === 'ipca-monthly') {
        if (!readIpca) throw new Error('Database not configured.');
        res.json({
          series,
          unit: '%',
          source: 'IBGE (SIDRA)',
          sourceTable: 1737,
          sourceVariable: 63,
          ...(await readIpca(series, parsed.data)),
        });
        return;
      }
      if (!read) throw new Error('Database not configured.');
      const result = await read(series, parsed.data);
      res.json({
        series,
        unit: '% per year',
        source: 'Banco Central do Brasil (SGS)',
        sourceSeries: selicSeries[series].id,
        license: 'https://opendatacommons.org/licenses/odbl/1-0/',
        ...result,
      });
    } catch {
      res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Stored observations are currently unavailable.',
        },
      });
    }
  });
  return router;
}

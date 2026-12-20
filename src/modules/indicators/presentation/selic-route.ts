import { Router } from 'express';
import { z } from 'zod';
import { selicSeries } from '../application/selic-series.js';
import type { SelicReader } from '../application/read-selic.js';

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

export function selicRoutes(read?: SelicReader) {
  const router = Router();
  router.get('/:series/observations', async (req, res) => {
    const series = req.params.series;
    if (series !== 'selic-target' && series !== 'selic-effective') {
      res.status(404).json({
        error: {
          code: 'UNKNOWN_SERIES',
          message: 'Unknown indicator series.',
        },
      });
      return;
    }
    const parsed = filters.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_QUERY',
          message:
            'Use inclusive from/to dates (up to 3660 days), optional after, limit (1–366) and asOf.',
        },
      });
      return;
    }
    try {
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

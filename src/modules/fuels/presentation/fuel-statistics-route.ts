import { Router } from 'express';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { createDatabase } from '../../../shared/database/client.js';
import {
  statisticLabel,
  statisticsCatalog,
} from '../infrastructure/anp-statistics.js';

const date = z.iso.date().refine((value) => !value.startsWith('0000'));
const label = z.string().trim().min(1).max(100).transform(statisticLabel);
const filters = z
  .strictObject({
    frequency: z.enum(['weekly', 'monthly']),
    level: z.enum(['country', 'region', 'state', 'municipality']),
    from: date,
    to: date,
    location: label.optional(),
    state: label.optional(),
    product: label.optional(),
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(100))
      .optional(),
    offset: z
      .string()
      .regex(/^\d{1,5}$/)
      .transform(Number)
      .optional(),
  })
  .refine(
    (q) =>
      q.from <= q.to &&
      Date.parse(q.to) - Date.parse(q.from) <= 3659 * 86400000,
  );

export function fuelStatisticsRoutes(
  db?: Pick<ReturnType<typeof createDatabase>['db'], 'execute'>,
) {
  const router = Router();
  router.get('/api/v1/fuels/statistics', async (req, res) => {
    const parsed = filters.safeParse(req.query);
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_QUERY',
          message:
            'Provide frequency, geographic level and inclusive from/to dates spanning at most 3660 days.',
        },
      });
      return;
    }
    const q = parsed.data;
    try {
      if (!db) throw new Error('Database not configured.');
      const limit = q.limit ?? 50,
        offset = q.offset ?? 0;
      const result = await db.execute(sql`
        select period_start::text as "periodStart",period_end::text as "periodEnd",location,nullif(state,'') as state,product,unit,
          mean::text,minimum::text,maximum::text,sample_count as "sampleCount"
        from fuel_statistics
        where frequency=${q.frequency} and level=${q.level} and period_start between ${q.from}::date and ${q.to}::date
        ${q.location ? sql`and location=${q.location}` : sql``}
        ${q.state ? sql`and state=${q.state}` : sql``}
        ${q.product ? sql`and product=${q.product}` : sql``}
        order by period_start,state,location,product,unit limit ${limit + 1} offset ${offset}`);
      res.json({
        frequency: q.frequency,
        level: q.level,
        source: 'ANP / LPC',
        sourceUrl: statisticsCatalog,
        data: result.rows.slice(0, limit),
        nextOffset:
          result.rows.length > limit && offset + limit <= 99999
            ? offset + limit
            : null,
      });
    } catch {
      res.status(503).json({
        error: {
          code: 'DATABASE_UNAVAILABLE',
          message: 'Stored ANP statistics are currently unavailable.',
        },
      });
    }
  });
  return router;
}

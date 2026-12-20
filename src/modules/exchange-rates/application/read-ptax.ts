import { z } from 'zod';
import { firstRealDate } from './ptax-history.js';

const day = z.iso
  .date()
  .min(10)
  .refine((d) => d >= firstRealDate);
export const ptaxFilters = z
  .strictObject({
    date: day.optional().meta({
      example: '2024-02-05',
      description: 'Return quotes for one day.',
    }),
    from: day.optional(),
    to: day.optional(),
    after: day.optional(),
    view: z.enum(['bulletins', 'closing']).default('bulletins'),
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(366))
      .optional(),
    asOf: z.union([z.iso.date(), z.iso.datetime({ offset: true })]).optional(),
  })
  .refine((q) => {
    if (q.from && q.to)
      return (
        !q.date &&
        q.view === 'closing' &&
        q.from <= q.to &&
        Date.parse(q.to) - Date.parse(q.from) <= 3659 * 86400000 &&
        (!q.after || (q.after >= q.from && q.after <= q.to))
      );
    return !q.from && !q.to && !q.after && !q.limit;
  });
export type PtaxQuery = z.output<typeof ptaxFilters>;
export const ptaxPath = '/api/v1/exchange-rates/usd-brl';

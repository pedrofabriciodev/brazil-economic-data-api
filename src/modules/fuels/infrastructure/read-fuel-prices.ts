import { sql } from 'drizzle-orm';
import { z } from 'zod';
import type { createDatabase } from '../../../shared/database/client.js';
import {
  currentBrazilDate,
  offsetDay,
} from '../../../shared/dates/calendar.js';

const product = z.enum([
  'gasoline-c',
  'gasoline-c-additive',
  'ethanol',
  'diesel-s500',
  'diesel-s10',
  'gnv',
  'glp-p13',
]);
const cnpj = z.string().regex(/^\d{14}$/);
const date = z.iso.date().refine((value) => !value.startsWith('0000'));
const cursor = z.object({
  date,
  cnpj,
  product,
  price: z.string().regex(/^\d{1,8}(?:\.\d{1,10})?$/),
});
const term = z.string().trim().min(1).max(100);
export const fuelFilters = z
  .strictObject({
    product: product.optional().meta({ example: 'gasoline-c' }),
    cnpj: cnpj.optional(),
    name: term.optional(),
    brand: term.optional(),
    state: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
    municipality: term.optional(),
    from: date.optional(),
    to: date.optional(),
    sort: z.enum(['date', 'price']).default('date'),
    limit: z
      .string()
      .regex(/^[1-9]\d{0,2}$/)
      .transform(Number)
      .pipe(z.number().max(100))
      .optional(),
    after: z
      .string()
      .max(256)
      .transform((value, ctx) => {
        try {
          return cursor.parse(
            JSON.parse(Buffer.from(value, 'base64url').toString('utf8')),
          );
        } catch {
          ctx.addIssue({ code: 'custom', message: 'Invalid cursor' });
          return z.NEVER;
        }
      })
      .optional(),
  })
  .refine(
    (q) =>
      Boolean(q.from) === Boolean(q.to) &&
      (!q.from ||
        !q.to ||
        (q.from <= q.to &&
          Date.parse(q.to) - Date.parse(q.from) <= 3659 * 86400000)) &&
      (q.sort !== 'price' || Boolean(q.product)),
  );

export function createFuelPriceReader(
  db: Pick<ReturnType<typeof createDatabase>['db'], 'execute'>,
) {
  return async (q: z.output<typeof fuelFilters>) => {
    const to = q.to ?? currentBrazilDate();
    const from = q.from ?? offsetDay(to, -29);
    const filters = [sql`true`];
    if (q.state) filters.push(sql`state=${q.state}`);
    if (q.municipality)
      filters.push(
        sql`municipality=${q.municipality.normalize('NFKD').replace(/\p{M}/gu, '').toUpperCase().replace(/\s+/g, ' ')}`,
      );
    if (q.name)
      filters.push(sql`strpos(lower(retailer->>'name'),lower(${q.name}))>0`);
    if (q.brand) filters.push(sql`lower(retailer->>'brand')=lower(${q.brand})`);
    const limit = q.limit ?? 50;
    const byPrice = q.sort === 'price';
    const key = sql`survey_date,cnpj,product`;
    const order = byPrice ? sql`latest.price,${key}` : key;
    if (q.after) {
      const boundary = sql`${q.after.date}::date,${q.after.cnpj},${q.after.product}`;
      filters.push(
        byPrice
          ? sql`(price,${key})>(${q.after.price}::numeric,${boundary})`
          : sql`(${key})>(${boundary})`,
      );
    }
    const result = await db.execute<
      z.output<typeof cursor> & {
        unit: string;
        state: string;
        municipality: string;
        retailer: unknown;
      }
    >(sql`
      with latest as (
        select distinct on (cnpj,product,survey_date) * from fuel_price_revisions
        where survey_date between ${from}::date and ${to}::date
        ${q.product ? sql`and product=${q.product}` : sql``}
        ${q.cnpj ? sql`and cnpj=${q.cnpj}` : sql``}
        order by cnpj,product,survey_date,revision desc
      )
      select survey_date::text as date,cnpj,product,price::text as price,unit,state,municipality,retailer
      from latest where ${sql.join(filters, sql` and `)}
      order by ${order} limit ${limit + 1}`);
    const data = result.rows.slice(0, limit);
    return {
      data,
      from,
      to,
      nextAfter:
        result.rows.length > limit
          ? Buffer.from(JSON.stringify(cursor.parse(data.at(-1)))).toString(
              'base64url',
            )
          : null,
    };
  };
}

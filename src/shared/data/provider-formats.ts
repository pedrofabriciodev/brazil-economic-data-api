import { z } from 'zod';

export const decimalText = /^-?\d+(?:\.\d+)?$/;

export const brazilianDate = z
  .string()
  .regex(/^\d{2}\/\d{2}\/\d{4}$/)
  .transform((value) => value.split('/').reverse().join('-'))
  .pipe(z.iso.date());

export const referenceMonth = z
  .string()
  .regex(/^(?!0000)\d{4}(0[1-9]|1[0-2])$/);

export function monthBounds(raw: string) {
  const key = referenceMonth.parse(raw);
  const start = key.slice(0, 4) + '-' + key.slice(4) + '-01';
  const end = new Date(start + 'T00:00:00Z');
  end.setUTCMonth(end.getUTCMonth() + 1, 0);
  return { start, end: end.toISOString().slice(0, 10) };
}

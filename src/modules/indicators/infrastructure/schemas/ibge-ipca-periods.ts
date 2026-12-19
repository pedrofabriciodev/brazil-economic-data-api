import { z } from 'zod';

const modificationDateSchema = z
  .string()
  .regex(/^\d{2}\/\d{2}\/\d{4}$/)
  .transform((value) => {
    const [day, month, year] = value.split('/');
    return `${year}-${month}-${day}`;
  })
  .pipe(z.iso.date());

const ibgeIpcaPeriodsSchema = z
  .array(
    z.object({
      id: z.string().regex(/^\d{4}(0[1-9]|1[0-2])$/),
      modificacao: modificationDateSchema,
    }),
  )
  .min(1)
  .refine(
    (periods) =>
      new Set(periods.map((period) => period.id)).size === periods.length,
    'Duplicate IBGE period',
  );

export function parseIpcaPeriods(payload: unknown) {
  return ibgeIpcaPeriodsSchema.parse(payload).map((period) => ({
    periodId: period.id,
    sourceModifiedOn: period.modificacao,
  }));
}

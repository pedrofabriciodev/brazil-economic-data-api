import {
  referenceMonth,
  brazilianDate,
} from '../../../../shared/data/provider-formats.js';
import { z } from 'zod';

const ibgeIpcaPeriodsSchema = z
  .array(
    z.object({
      id: referenceMonth,
      modificacao: brazilianDate,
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

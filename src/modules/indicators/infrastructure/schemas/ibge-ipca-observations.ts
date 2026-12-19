import { z } from 'zod';

import { parseIpcaValue } from './ibge-ipca-value.js';

const periodIdSchema = z.string().regex(/^\d{4}(0[1-9]|1[0-2])$/);

const responseSchema = z.array(
  z.object({
    id: z.string(),
    unidade: z.string(),
    resultados: z.array(
      z.object({
        series: z.array(
          z.object({
            localidade: z.object({
              id: z.string(),
              nivel: z.object({ id: z.string() }),
            }),
            serie: z.record(periodIdSchema, z.string()),
          }),
        ),
      }),
    ),
  }),
);

export function parseIpcaObservations(payload: unknown) {
  const variables = responseSchema.parse(payload);
  const matches = variables.filter((variable) => variable.id === '63');
  const [monthlyChange] = matches;

  if (matches.length !== 1 || !monthlyChange) {
    throw new Error('Expected exactly one IBGE variable 63.');
  }

  if (monthlyChange.unidade !== '%' && monthlyChange.unidade !== '') {
    throw new Error(`Unexpected IPCA unit: ${monthlyChange.unidade}`);
  }

  const nationalSeries = monthlyChange.resultados
    .flatMap((result) => result.series)
    .filter(
      ({ localidade }) => localidade.nivel.id === 'N1' && localidade.id === '1',
    );

  const [brazil] = nationalSeries;
  if (nationalSeries.length !== 1 || !brazil) {
    throw new Error('Expected exactly one national IPCA series for Brazil.');
  }

  return Object.entries(brazil.serie).map(([periodId, raw]) => ({
    periodId,
    ...parseIpcaValue(raw),
  }));
}

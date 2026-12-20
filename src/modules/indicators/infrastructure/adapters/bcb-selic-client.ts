import { z } from 'zod';

import {
  selicSeries,
  type SelicSeries,
} from '../../application/selic-series.js';

const rowsSchema = z.array(
  z.object({
    data: z
      .string()
      .regex(/^\d{2}\/\d{2}\/\d{4}$/)
      .transform((date) => date.split('/').reverse().join('-'))
      .pipe(z.iso.date()),
    valor: z.string().regex(/^-?\d+(?:\.\d+)?$/),
  }),
);

function isWeekendRange(start: string, end: string) {
  const days = (Date.parse(end) - Date.parse(start)) / 86_400_000;
  const weekday = new Date(start).getUTCDay();
  return (weekday === 6 && days <= 1) || (weekday === 0 && days === 0);
}

export async function fetchSelicObservations(
  series: SelicSeries,
  start: string,
  end: string,
  fetchFn: typeof fetch = fetch,
) {
  z.iso.date().parse(start);
  z.iso.date().parse(end);
  if (end < start) throw new Error('Invalid SGS date range.');
  const limit = new Date(start);
  limit.setUTCFullYear(limit.getUTCFullYear() + 10);
  if (Date.parse(end) >= limit.getTime())
    throw new Error(
      'Split the SGS date range into windows of at most ten years.',
    );

  const query = new URLSearchParams({
    formato: 'json',
    dataInicial: start.split('-').reverse().join('/'),
    dataFinal: end.split('-').reverse().join('/'),
  });
  const response = await fetchFn(
    `https://api.bcb.gov.br/dados/serie/bcdata.sgs.${selicSeries[series].id}/dados?${query}`,
    {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    },
  );
  if (!response.ok) {
    if (
      response.status === 404 &&
      series === 'selic-effective' &&
      isWeekendRange(start, end)
    ) {
      const error = z
        .object({
          erro: z.object({ statusCode: z.literal(404), detail: z.string() }),
        })
        .safeParse(await response.json().catch(() => null));
      if (
        error.success &&
        /(?:^|: )Value\(s\) not found$/.test(error.data.erro.detail)
      )
        return [];
    }
    throw new Error(
      `BCB SGS ${selicSeries[series].id} request failed with HTTP ${response.status}.`,
    );
  }
  const rows = rowsSchema.parse(await response.json());
  if (
    !rows.length &&
    !(series === 'selic-effective' && isWeekendRange(start, end))
  ) {
    throw new Error('Unexpected empty SGS response.');
  }
  const seen = new Set<string>();
  return rows.map(({ data, valor }) => {
    if (data < start || data > end || seen.has(data))
      throw new Error(`Unexpected or duplicate SGS date: ${data}`);
    seen.add(data);
    return { seriesCode: series, date: data, value: valor };
  });
}

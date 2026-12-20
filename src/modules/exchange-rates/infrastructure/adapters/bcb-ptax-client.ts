import { z } from 'zod';
import type { PtaxQuote } from '../../application/ptax-history.js';

const baseUrl =
  'https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/';
const timestamp = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2} [0-2]\d:[0-5]\d:[0-5]\d(?:\.\d+)?$/)
  .refine(
    (value) =>
      z.iso.date().safeParse(value.slice(0, 10)).success &&
      Number(value.slice(11, 13)) < 24,
  );
const quote = z.object({
  cotacaoCompra: z.number().positive(),
  cotacaoVenda: z.number().positive(),
  dataHoraCotacao: timestamp,
});

function bcbDate(date: string) {
  return `'${date.slice(5, 7)}-${date.slice(8)}-${date.slice(0, 4)}'`;
}

async function fetchQuotes(
  start: string,
  end: string,
  kind: 'bulletins' | 'closing',
  daily: boolean,
  fetchFn: typeof fetch,
) {
  z.iso.date().parse(start);
  z.iso.date().parse(end);
  if (end < start) throw new Error('Invalid PTAX date range.');
  if (start < '1994-07-01')
    throw new Error('USD/BRL coverage starts on 1994-07-01.');
  const intraday = kind === 'bulletins';
  const dateArgs = daily
    ? 'dataCotacao=@dataCotacao'
    : 'dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao';
  const operation = `Cotacao${intraday ? 'Moeda' : 'Dolar'}${daily ? 'Dia' : 'Periodo'}(${intraday ? 'moeda=@moeda,' : ''}${dateArgs})`;
  const url = new URL(operation, baseUrl);
  if (daily) url.searchParams.set('@dataCotacao', bcbDate(start));
  else {
    url.searchParams.set('@dataInicial', bcbDate(start));
    url.searchParams.set('@dataFinalCotacao', bcbDate(end));
    url.searchParams.set(
      '$orderby',
      intraday ? 'dataHoraCotacao,tipoBoletim' : 'dataHoraCotacao',
    );
    url.searchParams.set('$top', '500');
  }
  if (intraday) url.searchParams.set('@moeda', "'USD'");
  url.searchParams.set('$format', 'json');
  const schema = z.object({
    '@odata.nextLink': z.string().optional(),
    value: z.array(
      quote.extend({
        tipoBoletim: intraday
          ? z.string().min(1)
          : z.string().min(1).optional(),
      }),
    ),
  });
  const result: PtaxQuote[] = [];
  let page: URL | undefined = url;
  const seen = new Set<string>();
  const fullPages = new Set<string>();
  while (page) {
    if (seen.has(page.href)) throw new Error('Repeated PTAX page.');
    seen.add(page.href);
    const response = await fetchFn(page.href, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok)
      throw new Error(`BCB PTAX request failed with HTTP ${response.status}.`);
    const payload = schema.parse(await response.json());
    if (payload.value.length === 500) {
      const signature = JSON.stringify(payload.value);
      if (fullPages.has(signature))
        throw new Error('Repeated PTAX result page.');
      fullPages.add(signature);
    }
    for (const row of payload.value) {
      const date = row.dataHoraCotacao.slice(0, 10);
      if (date < start || date > end)
        throw new Error('PTAX returned an unexpected quotation date.');
      result.push({
        quotedAt: row.dataHoraCotacao,
        bulletinType: row.tipoBoletim ?? 'Fechamento PTAX',
        buy: String(row.cotacaoCompra),
        sell: String(row.cotacaoVenda),
      });
    }
    const next = payload['@odata.nextLink'];
    if (next) page = new URL(next, page);
    else if (!daily && payload.value.length === 500) {
      page = new URL(url);
      page.searchParams.set('$skip', String(result.length));
    } else page = undefined;
    if (
      page &&
      (page.origin !== url.origin ||
        !page.pathname.startsWith(new URL(baseUrl).pathname))
    )
      throw new Error('Unexpected PTAX continuation URL.');
  }
  return result;
}

export function fetchPtaxDay(
  date: string,
  kind: 'bulletins' | 'closing',
  fetchFn: typeof fetch = fetch,
) {
  return fetchQuotes(date, date, kind, true, fetchFn);
}
export function fetchPtaxPeriod(
  start: string,
  end: string,
  kind: 'bulletins' | 'closing',
  fetchFn: typeof fetch = fetch,
) {
  return fetchQuotes(start, end, kind, false, fetchFn);
}

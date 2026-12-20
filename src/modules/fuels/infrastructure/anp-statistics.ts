import { readFile } from 'node:fs/promises';
import { read, utils } from 'xlsx';
import { z } from 'zod';
import {
  brazilianDate,
  monthBounds,
} from '../../../shared/data/provider-formats.js';
import { offsetDay } from '../../../shared/dates/calendar.js';

export const statisticsCatalog =
  'https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/serie-historica-do-levantamento-de-precos';
export function statisticLabel(value: unknown) {
  return typeof value === 'string'
    ? value
        .normalize('NFKD')
        .replace(/\p{M}/gu, '')
        .trim()
        .toUpperCase()
        .replace(/\s+/g, ' ')
    : '';
}
function date(value: unknown) {
  return value instanceof Date
    ? z.iso.date().parse(value.toISOString().slice(0, 10))
    : brazilianDate.parse(value);
}
function metric(value: unknown) {
  if (value === null || value === undefined || value === '' || value === '-')
    return null;
  const text = String(value).trim().replace(',', '.');
  if (!/^\d+(?:\.\d+)?$/.test(text)) throw new Error('Invalid ANP statistic.');
  return text;
}

export function parseStatistics(rows: readonly (readonly unknown[])[]) {
  const index = rows.findIndex((row) =>
    row.map(statisticLabel).includes('PRECO MEDIO REVENDA'),
  );
  if (index < 0) throw new Error('ANP retail statistics header not found.');
  const headers = rows[index]!.map(statisticLabel);
  const frequency = headers.includes('MES') ? 'monthly' : 'weekly';
  const level = headers.includes('MUNICIPIO')
    ? 'municipality'
    : headers.includes('ESTADO')
      ? 'state'
      : headers.includes('REGIAO')
        ? 'region'
        : 'country';
  const required = [
    'PRODUTO',
    'UNIDADE DE MEDIDA',
    ...(frequency === 'monthly' ? ['MES'] : ['DATA INICIAL', 'DATA FINAL']),
  ];
  if (required.some((key) => !headers.includes(key)))
    throw new Error('Incomplete ANP statistics header.');
  return rows.slice(index + 1).flatMap((row, line) => {
    const get = (name: string) => row[headers.indexOf(name)];
    if (row.every((cell) => cell === null || cell === '')) return [];
    try {
      const product = statisticLabel(get('PRODUTO'));
      const unit = statisticLabel(get('UNIDADE DE MEDIDA')).replace(/\s/g, '');
      const state = ['state', 'municipality'].includes(level)
        ? statisticLabel(get('ESTADO'))
        : '';
      const location =
        level === 'country'
          ? 'BRASIL'
          : level === 'state'
            ? state
            : statisticLabel(get(level === 'region' ? 'REGIAO' : 'MUNICIPIO'));
      const start = date(get(frequency === 'monthly' ? 'MES' : 'DATA INICIAL'));
      const period =
        frequency === 'weekly'
          ? { start, end: date(get('DATA FINAL')) }
          : monthBounds(start.slice(0, 7).replace('-', ''));
      const mean = metric(get('PRECO MEDIO REVENDA'));
      const minimum = metric(get('PRECO MINIMO REVENDA'));
      const maximum = metric(get('PRECO MAXIMO REVENDA'));
      const count = metric(get('NUMERO DE POSTOS PESQUISADOS'));
      const sampleCount =
        count === null
          ? null
          : z.number().int().min(0).max(2147483647).parse(Number(count));
      if (
        !product ||
        !unit ||
        !location ||
        (level === 'municipality' && !state) ||
        period.end < period.start ||
        (frequency === 'weekly' && period.end > offsetDay(period.start, 6))
      )
        throw new Error('Invalid ANP period or dimensions.');
      if (mean === null) return [];
      return [
        {
          frequency,
          level,
          location,
          state,
          product,
          unit,
          periodStart: period.start,
          periodEnd: period.end,
          mean,
          minimum,
          maximum,
          sampleCount,
        },
      ];
    } catch (cause) {
      throw new Error(
        `Invalid ANP statistics at spreadsheet row ${index + line + 2}.`,
        { cause },
      );
    }
  });
}

export async function readStatistics(input: string | Buffer) {
  const workbook = read(
    typeof input === 'string' ? await readFile(input) : input,
    { cellDates: true, dense: true },
  );
  const rows = workbook.SheetNames.map((name) =>
    utils.sheet_to_json<unknown[]>(workbook.Sheets[name]!, {
      header: 1,
      defval: null,
      blankrows: false,
    }),
  )
    .filter((sheet) =>
      sheet.some((row) =>
        row.map(statisticLabel).includes('PRECO MEDIO REVENDA'),
      ),
    )
    .flatMap((sheet) => parseStatistics(sheet));
  if (!rows.length) throw new Error('No ANP retail statistics found.');
  return rows;
}

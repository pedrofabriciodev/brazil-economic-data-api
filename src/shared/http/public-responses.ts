import { z } from 'zod';
import { decimalText } from '../data/provider-formats.js';

const decimal = z
  .string()
  .regex(decimalText)
  .describe('Decimal string in the published unit.');
const instant = z.iso.datetime({ offset: true });
const day = z.iso.date();

export const healthResponse = z.object({ status: z.literal('ok') });

const indicatorHistory = z.object({
  data: z.array(z.object({ date: day, value: decimal, collectedAt: instant })),
  nextAfter: day.nullable(),
  lastSuccessfulUpdate: instant.nullable(),
  revisionCoverageStart: instant.nullable(),
});
export const indicatorObservationsResponse = z.union([
  indicatorHistory.extend({
    series: z.literal('ipca-monthly'),
    unit: z.literal('%'),
    source: z.literal('IBGE (SIDRA)'),
    sourceTable: z.literal(1737),
    sourceVariable: z.literal(63),
  }),
  indicatorHistory.extend({
    series: z.enum(['selic-target', 'selic-effective']),
    unit: z.literal('% per year'),
    source: z.literal('Banco Central do Brasil (SGS)'),
    sourceSeries: z.union([z.literal(432), z.literal(1178)]),
    license: z.url(),
  }),
]);

export const ptaxResponse = z.object({
  pair: z.literal('USD/BRL'),
  unit: z.literal('BRL per USD'),
  source: z.literal('Banco Central do Brasil (PTAX)'),
  license: z.url(),
  nextAfter: day.nullable(),
  data: z.array(
    z.object({
      quotedAt: z.string().describe('Quotation timestamp as published by BCB.'),
      bulletinType: z.string(),
      buy: decimal,
      sell: decimal,
      collectedAt: instant,
    }),
  ),
});

export const fuelPricesResponse = z.object({
  source: z.string(),
  sourceUrl: z.url(),
  from: day,
  to: day,
  nextAfter: z.string().nullable(),
  data: z.array(
    z.object({
      cnpj: z.string().regex(/^\d{14}$/),
      product: z.string(),
      date: day,
      price: decimal,
      unit: z.string(),
      state: z.string(),
      municipality: z.string(),
      retailer: z.object({
        name: z.string(),
        region: z.string(),
        street: z.string(),
        number: z.string(),
        complement: z.string(),
        neighborhood: z.string(),
        postalCode: z.string(),
        brand: z.string(),
      }),
    }),
  ),
});

export const fuelStatisticsResponse = z.object({
  frequency: z.enum(['weekly', 'monthly']),
  level: z.enum(['country', 'region', 'state', 'municipality']),
  source: z.string(),
  sourceUrl: z.url(),
  nextOffset: z.number().int().nonnegative().nullable(),
  data: z.array(
    z.object({
      periodStart: day,
      periodEnd: day,
      location: z.string(),
      state: z.string().nullable(),
      product: z.string(),
      unit: z.string(),
      mean: decimal,
      minimum: decimal.nullable(),
      maximum: decimal.nullable(),
      sampleCount: z.number().int().nonnegative().nullable(),
    }),
  ),
});

export const verificationRequestedResponse = z.object({
  data: z.object({ message: z.string() }),
});
export const verificationRedeemedResponse = z.object({
  data: z.union([
    z.object({
      action: z.enum(['issue', 'rotate']),
      key: z.string().regex(/^beda_[A-Za-z0-9_-]{43}$/),
    }),
    z.object({ action: z.literal('revoke'), key: z.null() }),
  ]),
});

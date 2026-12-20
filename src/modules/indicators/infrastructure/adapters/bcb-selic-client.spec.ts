import { expect, it, vi } from 'vitest';
import { decimalExamples } from '../../../../../tests/fixtures/provider-formats.js';
import { fetchSelicObservations } from './bcb-selic-client.js';

const start = '2024-02-03',
  end = '2024-02-04';

it.each(decimalExamples)('preserves the SGS decimal %s', async (valor) => {
  const rows = await fetchSelicObservations(
    'selic-target',
    '2024-02-29',
    '2024-02-29',
    async () => Response.json([{ data: '29/02/2024', valor }]),
  );
  expect(rows).toEqual([
    { seriesCode: 'selic-target', date: '2024-02-29', value: valor },
  ]);
});
const missing = () =>
  Response.json(
    {
      erro: {
        statusCode: 404,
        detail: 'SGSNegocioException: Value(s) not found',
      },
    },
    { status: 404 },
  );

it('retains weekend target observations and requests SGS 432 with Brazilian dates', async () => {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json([
      { data: '03/02/2024', valor: '11.25' },
      { data: '04/02/2024', valor: '11.25' },
    ]),
  );
  const rows = await fetchSelicObservations(
    'selic-target',
    start,
    end,
    fetchFn,
  );
  expect(rows).toEqual(
    [start, end].map((date) => ({
      seriesCode: 'selic-target',
      date,
      value: '11.25',
    })),
  );
  const url = new URL(String(fetchFn.mock.calls[0]![0]));
  expect(url.pathname).toContain('sgs.432/dados');
  expect(url.searchParams.get('dataInicial')).toBe('03/02/2024');
  expect(url.searchParams.get('dataFinal')).toBe('04/02/2024');
});

it('accepts the documented empty weekend for SGS 1178', async () => {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(missing());
  expect(
    await fetchSelicObservations('selic-effective', start, end, fetchFn),
  ).toEqual([]);
  expect(String(fetchFn.mock.calls[0]![0])).toContain('sgs.1178/dados');
});

it('propagates weekday, target and unrelated 404 errors', async () => {
  await expect(
    fetchSelicObservations(
      'selic-effective',
      '2024-02-05',
      '2024-02-05',
      async () => missing(),
    ),
  ).rejects.toThrow('HTTP 404');
  await expect(
    fetchSelicObservations('selic-target', start, end, async () => missing()),
  ).rejects.toThrow('HTTP 404');
  await expect(
    fetchSelicObservations(
      'selic-effective',
      start,
      end,
      async () => new Response(null, { status: 404 }),
    ),
  ).rejects.toThrow('HTTP 404');
});

it('rejects a reversed or oversized window before fetching', async () => {
  const fetchFn = vi.fn<typeof fetch>();
  await expect(
    fetchSelicObservations('selic-target', end, start, fetchFn),
  ).rejects.toThrow();
  await expect(
    fetchSelicObservations('selic-target', '2000-01-01', '2020-01-01', fetchFn),
  ).rejects.toThrow();
  expect(fetchFn).not.toHaveBeenCalled();
});

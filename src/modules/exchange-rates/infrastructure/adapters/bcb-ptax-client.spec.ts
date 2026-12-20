import { expect, it, vi } from 'vitest';
import { fetchPtaxDay } from './bcb-ptax-client.js';

const day = '2024-02-05';
const close = {
  cotacaoCompra: 5.0047,
  cotacaoVenda: 5.0053,
  dataHoraCotacao: day + ' 13:56:02.361',
};
it('preserves distinct fractional seconds and the source bulletin type', async () => {
  const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      value: [
        {
          ...close,
          cotacaoCompra: 5.0098,
          cotacaoVenda: 5.0104,
          dataHoraCotacao: day + ' 13:56:02.35',
          tipoBoletim: 'Intermediário',
        },
        { ...close, tipoBoletim: 'Fechamento PTAX' },
      ],
    }),
  );
  const rows = await fetchPtaxDay(day, 'bulletins', fetchFn);
  expect(rows.map((r) => r.quotedAt)).toEqual([
    day + ' 13:56:02.35',
    close.dataHoraCotacao,
  ]);
  expect(rows[1]).toEqual({
    quotedAt: close.dataHoraCotacao,
    bulletinType: 'Fechamento PTAX',
    buy: '5.0047',
    sell: '5.0053',
  });
  const url = new URL(String(fetchFn.mock.calls[0]![0]));
  expect(url.searchParams.get('@dataCotacao')).toBe("'02-05-2024'");
  expect(url.searchParams.get('@moeda')).toBe("'USD'");
});
it('maps the daily quote to the same closing bulletin', async () => {
  const daily = await fetchPtaxDay(day, 'closing', async () =>
    Response.json({ value: [close] }),
  );
  const intraday = await fetchPtaxDay(day, 'bulletins', async () =>
    Response.json({ value: [{ ...close, tipoBoletim: 'Fechamento PTAX' }] }),
  );
  expect(daily).toEqual(intraday);
});
it('preserves empty weekend responses and rejects pre-real dates', async () => {
  const fetchFn = vi
    .fn<typeof fetch>()
    .mockResolvedValue(Response.json({ value: [] }));
  expect(await fetchPtaxDay('2024-02-03', 'closing', fetchFn)).toEqual([]);
  await expect(fetchPtaxDay('1994-06-30', 'closing', fetchFn)).rejects.toThrow(
    '1994-07-01',
  );
  expect(fetchFn).toHaveBeenCalledTimes(1);
});

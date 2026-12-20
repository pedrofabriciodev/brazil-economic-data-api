import { describe, expect, it, vi } from 'vitest';
import { ZodError } from 'zod';

import {
  checkIpcaMetadata,
  fetchIpcaPeriods,
  fetchIpcaObservations,
} from './ibge-ipca-client.js';

describe('checkIpcaMetadata', () => {
  it('reports the HTTP status when IBGE is unavailable', async () => {
    const fetchUnavailable = async () =>
      new Response('Service unavailable', { status: 503 });

    await expect(checkIpcaMetadata(fetchUnavailable)).rejects.toThrow(
      'IBGE metadata request failed with HTTP 503.',
    );
  });

  it('validates the metadata even when the HTTP request succeeds', async () => {
    const fetchWrongTable = async () =>
      Response.json({
        id: 9999,
        periodicidade: { frequencia: 'mensal' },
        nivelTerritorial: { Administrativo: ['N1'] },
        variaveis: [{ id: 63, unidade: '%' }],
      });

    await expect(checkIpcaMetadata(fetchWrongTable)).rejects.toMatchObject({
      message: 'Invalid IPCA metadata payload.',
      cause: expect.any(ZodError),
    });
  });
});

describe('fetchIpcaPeriods', () => {
  it('requests the available periods and returns normalized dates', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json([{ id: '197912', modificacao: '10/07/2008' }]),
      );

    const periods = await fetchIpcaPeriods(fetchFn);

    expect(fetchFn).toHaveBeenCalledWith(
      'https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos',
      expect.objectContaining({ headers: { Accept: 'application/json' } }),
    );
    expect(periods).toEqual([
      { periodId: '197912', sourceModifiedOn: '2008-07-10' },
    ]);
  });
});

describe('fetchIpcaObservations', () => {
  const januaryResponse = [
    {
      id: '63',
      unidade: '%',
      resultados: [
        {
          series: [
            {
              localidade: { id: '1', nivel: { id: 'N1' } },
              serie: { '202401': '0.42' },
            },
          ],
        },
      ],
    },
  ];

  it('requests the monthly national series and returns parsed observations', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(januaryResponse));

    const result = await fetchIpcaObservations(['202401'], fetchFn);

    const [input] = fetchFn.mock.calls[0]!;
    const url = new URL(String(input));
    expect(url.pathname).toBe(
      '/api/v3/agregados/1737/periodos/202401/variaveis/63',
    );
    expect(url.searchParams.get('localidades')).toBe('N1[all]');
    expect(result).toEqual([
      { periodId: '202401', kind: 'numeric', value: '0.42' },
    ]);
  });

  it('rejects a partial response for a multi-month request', async () => {
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(Response.json(januaryResponse));

    await expect(
      fetchIpcaObservations(['202401', '202402'], fetchFn),
    ).rejects.toThrow('IBGE omitted requested IPCA period: 202402');

    const [input] = fetchFn.mock.calls[0]!;
    expect(decodeURIComponent(new URL(String(input)).pathname)).toContain(
      '/periodos/202401|202402/variaveis/63',
    );
  });
});

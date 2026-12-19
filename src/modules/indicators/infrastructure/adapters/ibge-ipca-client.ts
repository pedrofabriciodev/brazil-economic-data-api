import { validateIpcaMetadata } from '../schemas/ibge-ipca-metadata.js';
import { parseIpcaPeriods } from '../schemas/ibge-ipca-periods.js';
import { parseIpcaObservations } from '../schemas/ibge-ipca-observations.js';

const baseUrl = 'https://servicodados.ibge.gov.br/api/v3/agregados/1737';

async function fetchIbgeJson(
  path: string,
  resource: string,
  fetchFn: typeof fetch,
): Promise<unknown> {
  const response = await fetchFn(`${baseUrl}/${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `IBGE ${resource} request failed with HTTP ${response.status}.`,
    );
  }

  return response.json();
}

export async function checkIpcaMetadata(
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  const payload = await fetchIbgeJson('metadados', 'metadata', fetchFn);
  validateIpcaMetadata(payload);
}

export async function fetchIpcaPeriods(fetchFn: typeof fetch = fetch) {
  const payload = await fetchIbgeJson('periodos', 'periods', fetchFn);
  return parseIpcaPeriods(payload);
}

export async function fetchIpcaObservations(
  periodIds: readonly string[],
  fetchFn: typeof fetch = fetch,
) {
  if (periodIds.length === 0) {
    throw new Error('At least one IPCA period is required.');
  }

  const requested = new Set(periodIds);

  for (const periodId of requested) {
    if (!/^\d{4}(0[1-9]|1[0-2])$/.test(periodId)) {
      throw new Error(`Invalid IPCA period: ${periodId}`);
    }
  }

  const periods = encodeURIComponent([...requested].join('|'));
  const query = new URLSearchParams({ localidades: 'N1[all]' });
  const path = `periodos/${periods}/variaveis/63?${query}`;
  const payload = await fetchIbgeJson(path, 'observations', fetchFn);
  const observations = parseIpcaObservations(payload);

  const received = new Set(observations.map(({ periodId }) => periodId));
  for (const periodId of requested) {
    if (!received.has(periodId)) {
      throw new Error(`IBGE omitted requested IPCA period: ${periodId}`);
    }
  }
  for (const periodId of received) {
    if (!requested.has(periodId)) {
      throw new Error(`IBGE returned unexpected IPCA period: ${periodId}`);
    }
  }

  return observations;
}

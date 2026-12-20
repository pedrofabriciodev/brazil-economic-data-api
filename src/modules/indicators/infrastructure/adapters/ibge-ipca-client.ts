import { validateIpcaMetadata } from '../schemas/ibge-ipca-metadata.js';
import { IpcaPayloadError } from '../../application/ipca-payload-error.js';
import { parseIpcaPeriods } from '../schemas/ibge-ipca-periods.js';
import { parseIpcaObservations } from '../schemas/ibge-ipca-observations.js';

const baseUrl = 'https://servicodados.ibge.gov.br/api/v3/agregados/1737';

async function fetchIbgeJson<T>(
  path: string,
  resource: IpcaPayloadError['resource'],
  fetchFn: typeof fetch,
  parse: (payload: unknown) => T,
): Promise<T> {
  const response = await fetchFn(`${baseUrl}/${path}`, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `IBGE ${resource} request failed with HTTP ${response.status}.`,
    );
  }

  const payload = await response.json().catch((cause: unknown) => {
    if (cause instanceof SyntaxError)
      throw new IpcaPayloadError(resource, cause, 'Malformed JSON.');
    throw cause;
  });
  try {
    return parse(payload);
  } catch (cause) {
    throw new IpcaPayloadError(resource, cause);
  }
}

export async function checkIpcaMetadata(
  fetchFn: typeof fetch = fetch,
): Promise<void> {
  await fetchIbgeJson('metadados', 'metadata', fetchFn, validateIpcaMetadata);
}

export async function fetchIpcaPeriods(fetchFn: typeof fetch = fetch) {
  return fetchIbgeJson('periodos', 'periods', fetchFn, parseIpcaPeriods);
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
  const observations = await fetchIbgeJson(
    path,
    'observations',
    fetchFn,
    parseIpcaObservations,
  );

  const received = new Set(observations.map(({ periodId }) => periodId));
  for (const periodId of requested) {
    if (!received.has(periodId)) {
      throw new IpcaPayloadError(
        'observations',
        undefined,
        `IBGE omitted requested IPCA period: ${periodId}`,
      );
    }
  }
  for (const periodId of received) {
    if (!requested.has(periodId)) {
      throw new IpcaPayloadError(
        'observations',
        undefined,
        `IBGE returned unexpected IPCA period: ${periodId}`,
      );
    }
  }

  return observations;
}

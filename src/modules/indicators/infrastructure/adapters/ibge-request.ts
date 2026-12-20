const transient = new Set([408, 429, 500, 502, 503, 504]);
function retryDelay(header: string | null, attempt: number) {
  let minimum = 0;
  if (header && /^\d+$/.test(header)) minimum = Number(header) * 1000;
  else if (header && /^[A-Za-z]{3},/.test(header))
    minimum = Math.max(0, Date.parse(header) - Date.now()) || 0;
  return Math.max(minimum, Math.floor(Math.random() * 250 * 2 ** attempt));
}

export async function requestIbgeJson(
  url: string,
  resource: string,
  fetchFn: typeof fetch,
): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    let delay = retryDelay(null, attempt);
    try {
      const response = await fetchFn(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10_000),
      });
      if (response.ok) return await response.json();
      delay = retryDelay(response.headers.get('Retry-After'), attempt);
      await response.body?.cancel();
      if (!transient.has(response.status) || attempt === 2 || delay > 30_000)
        throw new Error(
          `IBGE ${resource} request failed with HTTP ${response.status}.`,
        );
    } catch (error) {
      if (
        attempt === 2 ||
        !(
          error instanceof TypeError ||
          (error instanceof Error &&
            ['TimeoutError', 'AbortError'].includes(error.name))
        )
      )
        throw error;
    }
    await new Promise<void>((resolve) => setTimeout(resolve, delay));
  }
}

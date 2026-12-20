import { afterEach, expect, it, vi } from 'vitest';
import { requestIbgeJson } from './ibge-request.js';

afterEach(() => vi.useRealTimers());
it.each(['2', 'Wed, 01 Jan 2025 00:00:02 GMT'])(
  'waits until Retry-After %s before retrying',
  async (header) => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2025-01-01T00:00:00Z'));
    const get = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(null, { status: 429, headers: { 'Retry-After': header } }),
      )
      .mockResolvedValueOnce(Response.json(['ok']));
    const result = requestIbgeJson('https://example.org', 'metadata', get);
    await vi.advanceTimersByTimeAsync(1999);
    expect(get).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toEqual(['ok']);
  },
);
it('exhausts the three-attempt budget on transient transport failures', async () => {
  vi.useFakeTimers();
  const get = vi
    .fn<typeof fetch>()
    .mockRejectedValue(new TypeError('fetch failed'));
  const result = expect(
    requestIbgeJson('https://example.org', 'metadata', get),
  ).rejects.toThrow('fetch failed');
  await vi.runAllTimersAsync();
  await result;
  expect(get).toHaveBeenCalledTimes(3);
});
it.each([
  [429, '60'],
  [404, '0'],
] as const)(
  'stops on HTTP %i when retrying is inappropriate',
  async (status, header) => {
    const get = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(null, { status, headers: { 'Retry-After': header } }),
      );
    await expect(
      requestIbgeJson('https://example.org', 'metadata', get),
    ).rejects.toThrow('HTTP ' + status);
    expect(get).toHaveBeenCalledTimes(1);
  },
);

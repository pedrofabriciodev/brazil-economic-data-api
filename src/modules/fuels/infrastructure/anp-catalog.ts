import { createWriteStream } from 'node:fs';
import { unlink } from 'node:fs/promises';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { offsetDay } from '../../../shared/dates/calendar.js';

const assets =
  'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/';

export function selectAnpReleases(html: string, from: string, to: string) {
  const entries = new Map<
    string,
    { url: string; start: string; end: string; semester: boolean }
  >();
  for (const match of html.matchAll(/href="([^"]+\.(?:csv|zip))"/gi)) {
    const url = match[1]!;
    if (!url.startsWith(assets)) continue;
    const path = url.slice(assets.length);
    const half = /^dsas\/(?:ca|glp)\/[^/]*(\d{4})-0([12])\.(?:csv|zip)$/i.exec(
      path,
    );
    const month = /^dsan\/(\d{4})\/(0[1-9]|1[0-2])-[^/]+\.csv$/i.exec(path);
    if (!half && !month) continue;
    const year = Number((half ?? month)![1]);
    const m = half ? (Number(half[2]) - 1) * 6 + 1 : Number(month![2]);
    const after = m + (half ? 6 : 1);
    const start = `${year}-${String(m).padStart(2, '0')}-01`;
    const end = offsetDay(
      after === 13
        ? `${year + 1}-01-01`
        : `${year}-${String(after).padStart(2, '0')}-01`,
      -1,
    );
    entries.set(url, { url, start, end, semester: Boolean(half) });
  }
  if (!entries.size)
    throw new Error('No recognized ANP releases in the official catalog.');
  const manifest = [...entries.values()];
  return manifest
    .filter(
      (entry) =>
        entry.end >= from &&
        entry.start <= to &&
        (entry.semester ||
          !['ca', 'glp'].every((group) =>
            manifest.some(
              (a) =>
                a.semester &&
                a.url.includes(`/dsas/${group}/`) &&
                a.start <= entry.start &&
                a.end >= entry.end,
            ),
          )),
    )
    .sort(
      (a, b) => a.start.localeCompare(b.start) || a.url.localeCompare(b.url),
    );
}

export async function downloadAnpRelease(url: string, path: string) {
  if (!url.startsWith(assets))
    throw new Error('Expected an official ANP release URL.');
  for (let attempt = 1; ; attempt++) {
    try {
      await streamRelease(url, path);
      return;
    } catch (error) {
      const cause = error instanceof Error ? error.cause : undefined;
      if (
        attempt === 3 ||
        typeof cause !== 'object' ||
        !cause ||
        !('code' in cause) ||
        cause.code !== 'UND_ERR_SOCKET'
      )
        throw error;
      await unlink(path).catch((failure: NodeJS.ErrnoException) => {
        if (failure.code !== 'ENOENT') throw failure;
      });
    }
  }
}

async function streamRelease(url: string, path: string) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(300_000),
  });
  if (!response.ok || !response.body)
    throw new Error(`ANP download failed with HTTP ${response.status}.`);
  let bytes = 0;
  const limit = new Transform({
    transform(chunk: Buffer, _encoding, done) {
      bytes += chunk.length;
      done(
        bytes > 512 * 1024 * 1024
          ? new Error('ANP download exceeds 512 MiB.')
          : null,
        chunk,
      );
    },
  });
  await pipeline(
    Readable.fromWeb(response.body),
    limit,
    createWriteStream(path, { flags: 'wx' }),
  );
}

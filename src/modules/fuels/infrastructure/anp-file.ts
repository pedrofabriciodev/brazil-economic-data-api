import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { Readable } from 'node:stream';
import { openPromise } from 'yauzl';
import { readAnpCsv, type FuelSurvey } from './anp-csv.js';

export async function fingerprint(path: string) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function encoding(input: Readable) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    for await (const chunk of input) decoder.decode(chunk, { stream: true });
    decoder.decode();
    return 'utf-8';
  } catch (error) {
    if (
      error instanceof TypeError &&
      'code' in error &&
      error.code === 'ERR_ENCODING_INVALID_ENCODED_DATA'
    )
      return 'windows-1252';
    throw error;
  }
}

export async function readAnpFile(
  path: string,
  name: string,
  consume: (row: FuelSurvey) => Promise<void>,
) {
  if (/\.csv$/i.test(name)) {
    const codec = await encoding(createReadStream(path));
    await readAnpCsv(createReadStream(path), codec, consume);
    return;
  }
  if (!/\.zip$/i.test(name))
    throw new Error('Expected an ANP CSV or ZIP file.');
  const zip = await openPromise(path, { lazyEntries: true, autoClose: false });
  try {
    let csvs = 0;
    for await (const entry of zip.eachEntry()) {
      if (!/\.csv$/i.test(entry.fileName)) continue;
      if (++csvs > 20 || entry.uncompressedSize > 512 * 1024 * 1024)
        throw new Error('ANP archive exceeds the supported size.');
      const codec = await encoding(await zip.openReadStreamPromise(entry));
      await readAnpCsv(await zip.openReadStreamPromise(entry), codec, consume);
    }
    if (!csvs) throw new Error('ANP archive contains no CSV files.');
  } finally {
    zip.close();
  }
}

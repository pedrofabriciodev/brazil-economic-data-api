import { mkdtemp, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import { createDatabase } from '../shared/database/client.js';
import { currentBrazilDate, offsetDay } from '../shared/dates/calendar.js';
import {
  anpCatalog,
  importAnpFile,
} from '../modules/fuels/infrastructure/import-anp.js';
import {
  downloadAnpRelease,
  selectAnpReleases,
} from '../modules/fuels/infrastructure/anp-catalog.js';

const { values } = parseArgs({
  options: {
    file: { type: 'string' },
    from: { type: 'string' },
    to: { type: 'string' },
    'accept-corrections': { type: 'boolean' },
  },
});
const today = currentBrazilDate();
const to = z.iso.date().parse(values.to ?? today);
const anniversary = `${Number(to.slice(0, 4)) - 5}${to.slice(4)}`;
const from = z.iso
  .date()
  .parse(
    values.from ??
      (z.iso.date().safeParse(anniversary).success
        ? anniversary
        : offsetDay(`${anniversary.slice(0, 7)}-01`, 27)),
  );
if (from > to || to > today) throw new Error('Expected from <= to <= today.');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (values['accept-corrections'] && !values.file)
  throw new Error('Confirm corrections for one reviewed file via --file.');
const { db, close } = createDatabase(process.env.DATABASE_URL);
try {
  if (values.file) {
    console.log(
      await importAnpFile(
        db,
        { path: values.file, name: basename(values.file) },
        { from, to },
        values['accept-corrections'],
      ),
    );
  } else {
    const catalog = await fetch(anpCatalog, {
      signal: AbortSignal.timeout(30_000),
    });
    if (!catalog.ok)
      throw new Error(`ANP catalog returned HTTP ${catalog.status}.`);
    const releases = selectAnpReleases(await catalog.text(), from, to);
    if (!releases.length)
      throw new Error('No published ANP releases match this interval.');
    const folder = await mkdtemp(join(tmpdir(), 'anp-lpc-'));
    try {
      for (const { url } of releases) {
        const name = basename(new URL(url).pathname);
        const path = join(folder, name);
        try {
          await downloadAnpRelease(url, path);
          console.log(
            name,
            await importAnpFile(db, { path, name, url }, { from, to }),
          );
        } finally {
          await unlink(path).catch((error: NodeJS.ErrnoException) => {
            if (error.code !== 'ENOENT') throw error;
          });
        }
      }
    } finally {
      await rmdir(folder);
    }
  }
} finally {
  await close();
}

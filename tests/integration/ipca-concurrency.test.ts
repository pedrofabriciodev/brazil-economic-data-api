import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { sql } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createDatabase } from '../../src/shared/database/client.js';
import { ensureIpcaCatalog } from '../../src/modules/indicators/infrastructure/repositories/ensure-ipca-catalog.js';
import { createIpcaImportRun } from '../../src/modules/indicators/infrastructure/repositories/create-ipca-import-run.js';
import { startIpcaImportRun } from '../../src/modules/indicators/infrastructure/repositories/start-ipca-import-run.js';
import {
  publishIpcaRun,
  readIpcaCheckpoint,
} from '../../src/modules/indicators/infrastructure/repositories/publish-ipca-run.js';
import { observationRevisions } from '../../src/shared/database/schema.js';

const url = process.env.TEST_DATABASE_URL;
it.skipIf(!url)(
  'serializes concurrent first publications and an identical replay',
  async () => {
    const target = new URL(url!);
    if (target.pathname !== '/brazil_economic_data_test')
      throw new Error('Expected isolated test database.');
    const schema = 'ipca_test_' + randomUUID().replaceAll('-', '');
    const admin = createDatabase(url!);
    target.searchParams.set('options', '-c search_path=' + schema);
    const { db, close } = createDatabase(target.href);
    try {
      await admin.db.execute(sql.raw('create schema ' + schema));
      const ddl = await readFile('drizzle/0000_initial_schema.sql', 'utf8');
      await db.execute(
        sql.raw(ddl.replaceAll('"public".', '"' + schema + '".')),
      );
      await ensureIpcaCatalog(db);
      async function start() {
        const id = await createIpcaImportRun(db);
        await startIpcaImportRun(db, id);
        return id;
      }
      const initial = await readIpcaCheckpoint(db);
      const ids = await Promise.all([start(), start()]);
      const readings = [
        {
          kind: 'numeric' as const,
          value: '0.42',
          periodId: '202401',
          sourceModifiedOn: '2024-02-01',
        },
      ];
      const attempts = await Promise.allSettled(
        ids.map((id) => publishIpcaRun(db, id, initial, readings)),
      );
      expect(attempts.filter((a) => a.status === 'fulfilled')).toHaveLength(1);
      expect(
        attempts.find((a) => a.status === 'rejected')?.reason.message,
      ).toContain('checkpoint changed');
      const checkpoint = await readIpcaCheckpoint(db);
      expect(ids).toContain(checkpoint.runId);
      expect(
        await publishIpcaRun(db, await start(), checkpoint, readings),
      ).toMatchObject({ published: 0 });
      expect(
        await db
          .select({
            revision: observationRevisions.revisionNumber,
            value: observationRevisions.value,
          })
          .from(observationRevisions),
      ).toEqual([{ revision: 1, value: '0.42' }]);
    } finally {
      await close();
      try {
        await admin.db.execute(
          sql.raw('drop schema if exists ' + schema + ' cascade'),
        );
      } finally {
        await admin.close();
      }
    }
  },
);

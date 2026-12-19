import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../../../../shared/database/client.js';
import { importRuns } from '../../../../shared/database/schema.js';

export async function failIpcaImportRun(
  db: Database,
  runId: string,
  failure: { code: string; message: string },
): Promise<void> {
  const [failed] = await db
    .update(importRuns)
    .set({
      status: 'FAILED',
      finishedAt: sql`clock_timestamp()`,
      failureCode: failure.code,
      failureMessage: failure.message,
    })
    .where(
      and(
        eq(importRuns.id, runId),
        eq(importRuns.sourceCode, 'ibge-sidra-1737'),
        eq(importRuns.resourceKey, 'ipca-monthly'),
        eq(importRuns.status, 'RUNNING'),
      ),
    )
    .returning({ id: importRuns.id });

  if (!failed) {
    throw new Error(`Expected a running IPCA import run: ${runId}`);
  }
}

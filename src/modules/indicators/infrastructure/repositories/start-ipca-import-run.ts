import { and, eq, sql } from 'drizzle-orm';

import type { Database } from '../../../../shared/database/client.js';
import { importRuns } from '../../../../shared/database/schema.js';

export async function startIpcaImportRun(
  db: Database,
  runId: string,
): Promise<void> {
  const [started] = await db
    .update(importRuns)
    .set({
      status: 'RUNNING',
      startedAt: sql`clock_timestamp()`,
    })
    .where(
      and(
        eq(importRuns.id, runId),
        eq(importRuns.sourceCode, 'ibge-sidra-1737'),
        eq(importRuns.resourceKey, 'ipca-monthly'),
        eq(importRuns.status, 'PENDING'),
      ),
    )
    .returning({ id: importRuns.id });

  if (!started) {
    throw new Error(`Expected a pending IPCA import run: ${runId}`);
  }
}

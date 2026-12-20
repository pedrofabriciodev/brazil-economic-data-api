import { importScope } from '../../../imports/import-context.js';
import type { Database } from '../../../../shared/database/client.js';
import { importRuns } from '../../../../shared/database/schema.js';

export async function createIpcaImportRun(db: Database): Promise<string> {
  const [run] = await db
    .insert(importRuns)
    .values({
      sourceCode: 'ibge-sidra-1737',
      resourceKey: 'ipca-monthly',
      scope: {
        ...importScope(),
        tableId: '1737',
        variableId: '63',
        territorialLevel: 'N1',
        locationId: '1',
      },
    })
    .returning({ id: importRuns.id });

  if (!run) {
    throw new Error('Failed to create the IPCA import run.');
  }

  return run.id;
}

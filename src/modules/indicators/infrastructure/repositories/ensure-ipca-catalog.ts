import type { Database } from '../../../../shared/database/client.js';
import {
  dataSources,
  indicatorSeries,
} from '../../../../shared/database/schema.js';

export async function ensureIpcaCatalog(db: Database): Promise<void> {
  await db.transaction(async (tx) => {
    await tx
      .insert(dataSources)
      .values({
        code: 'ibge-sidra-1737',
        institution: 'IBGE',
        resourceName: 'SIDRA table 1737',
        referenceUrl: 'https://sidra.ibge.gov.br/tabela/1737',
        retrievalUrl: 'https://servicodados.ibge.gov.br/api/v3/agregados/1737',
        attribution: 'IBGE/SIDRA, table 1737, variable 63',
      })
      .onConflictDoNothing({ target: dataSources.code });

    await tx
      .insert(indicatorSeries)
      .values({
        code: 'ipca-monthly',
        sourceCode: 'ibge-sidra-1737',
        name: 'National monthly IPCA change',
        definition: 'Monthly percentage change in the national IPCA.',
        frequency: 'monthly',
        unit: '%',
        geographicScope: 'Brazil',
        sourceMetadata: {
          tableId: '1737',
          variableId: '63',
          territorialLevel: 'N1',
          locationId: '1',
        },
      })
      .onConflictDoNothing({ target: indicatorSeries.code });
  });
}

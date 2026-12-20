import { importScope } from '../../imports/import-context.js';
import { and, eq, sql } from 'drizzle-orm';
import type { createDatabase } from '../../../shared/database/client.js';
import { dataSources, importRuns } from '../../../shared/database/schema.js';
import { readAnpFile, fingerprint } from './anp-file.js';
import type { FuelSurvey } from './anp-csv.js';

export const anpCatalog =
  'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis';
const sourceCode = 'anp-lpc';
type Database = Pick<
  ReturnType<typeof createDatabase>['db'],
  'insert' | 'transaction' | 'update'
>;

export async function importAnpFile(
  db: Database,
  file: { path: string; name: string; url?: string },
  range: { from: string; to: string },
  acceptCorrections = false,
) {
  const sha256 = await fingerprint(file.path);
  const resourceKey = 'retail-prices';
  const [run] = await db.transaction(async (tx) => {
    await tx
      .insert(dataSources)
      .values({
        code: sourceCode,
        institution: 'ANP',
        resourceName: 'Levantamento de Preços de Combustíveis',
        referenceUrl: anpCatalog,
        retrievalUrl: anpCatalog,
        attribution: 'ANP / Levantamento de Preços de Combustíveis (LPC)',
      })
      .onConflictDoNothing();
    return tx
      .insert(importRuns)
      .values({
        sourceCode,
        resourceKey,
        status: 'RUNNING',
        startedAt: sql`clock_timestamp()`,
        scope: {
          ...importScope(),
          file: file.name,
          url: file.url ?? null,
          sha256,
          ...range,
          acceptCorrections,
        },
      })
      .returning({ id: importRuns.id });
  });
  if (!run) throw new Error('Could not start ANP import.');
  const runFilter = and(
    eq(importRuns.id, run.id),
    eq(importRuns.status, 'RUNNING'),
  );
  let read = 0,
    eligible = 0;
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`create temporary table anp_price_stage (
        cnpj text, product text, survey_date date, price numeric, unit text,
        state text, municipality text, retailer jsonb
      ) on commit drop`);
      let batch: FuelSurvey[] = [];
      async function flush() {
        if (!batch.length) return;
        await tx.execute(sql`insert into anp_price_stage
          select cnpj,product,"surveyDate",price,unit,state,municipality,retailer
          from jsonb_to_recordset(${JSON.stringify(batch)}::jsonb) as s(
            cnpj text,product text,"surveyDate" date,price numeric,unit text,state text,municipality text,retailer jsonb)`);
        batch = [];
      }
      await readAnpFile(file.path, file.name, async (row) => {
        read++;
        if (row.surveyDate < range.from || row.surveyDate > range.to) return;
        eligible++;
        batch.push(row);
        if (batch.length === 1000) await flush();
      });
      await flush();
      if (!read) throw new Error('ANP file contains no surveys.');
      if ((await fingerprint(file.path)) !== sha256)
        throw new Error('ANP file changed during processing.');
      const conflicts = await tx.execute(sql`select 1 from anp_price_stage
        group by cnpj,product,survey_date having min(price)<>max(price) or min(state)<>max(state) or min(municipality)<>max(municipality) limit 1`);
      if (conflicts.rows.length)
        throw new Error(
          'ANP file contains conflicting surveys for the same retailer, product and date.',
        );
      await tx
        .select({ code: dataSources.code })
        .from(dataSources)
        .where(eq(dataSources.code, sourceCode))
        .for('update');
      const result = await tx.execute<{
        published: number;
        overlaps: number;
      }>(sql`
        with rows as (
          select distinct on (cnpj,product,survey_date) * from anp_price_stage
          order by cnpj,product,survey_date,retailer::text
        ), compared as materialized (
          select s.*,p.revision as previous_revision,p.price as previous_price
          from rows s left join lateral (
            select revision,price from fuel_price_revisions p
            where (p.cnpj,p.product,p.survey_date)=(s.cnpj,s.product,s.survey_date)
            order by revision desc limit 1
          ) p on true
        ), published as (
          insert into fuel_price_revisions(cnpj,product,survey_date,revision,price,unit,state,municipality,retailer,collected_at,import_run_id)
          select cnpj,product,survey_date,coalesce(previous_revision,0)+1,price,unit,state,municipality,retailer,statement_timestamp(),${run.id}
          from compared where previous_revision is null or (${acceptCorrections} and price<>previous_price)
          returning 1
        )
        select (select count(*)::int from published) as published,
               count(*) filter (where price<>previous_price)::int as overlaps from compared`);
      const { published, overlaps } = result.rows[0]!;
      if (overlaps && !acceptCorrections)
        throw new Error(
          `Found ${overlaps} overlapping prices that differ. Verify the official correction before retrying.`,
        );
      await tx.execute(sql`drop table anp_price_stage`);
      await tx
        .update(importRuns)
        .set({
          status: 'COMPLETED',
          finishedAt: sql`clock_timestamp()`,
          recordsRead: read,
          recordsPublished: published,
        })
        .where(runFilter);
      return { runId: run.id, read, eligible, published, overlaps };
    });
  } catch (error) {
    await db
      .update(importRuns)
      .set({
        status: 'FAILED',
        finishedAt: sql`clock_timestamp()`,
        recordsRead: read,
        failureCode: 'ANP_IMPORT_FAILED',
        failureMessage:
          error instanceof Error
            ? error.message.slice(0, 300)
            : 'ANP import failed.',
      })
      .where(runFilter);
    throw error;
  }
}

import { importScope } from '../../imports/import-context.js';
import { basename } from 'node:path';
import { currentLogger } from '../../../shared/logging/logger.js';
import { eq, sql } from 'drizzle-orm';
import type { DatabaseSession } from '../../../shared/database/client.js';
import {
  dataSources,
  importRuns,
  fuelStatistics,
} from '../../../shared/database/schema.js';
import { readStatistics, statisticsCatalog } from './anp-statistics.js';

const base = new URL('./shlp/', statisticsCatalog).href;
async function downloadOnce(url: string) {
  const response = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(180_000),
  });
  if (!response.ok || !response.body)
    throw new Error(`ANP download failed with HTTP ${response.status}.`);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > 100 * 1024 * 1024) throw new Error('Workbook exceeds 100 MiB.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}
async function download(url: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await downloadOnce(url);
    } catch (error) {
      if (
        attempt === 3 ||
        !(
          error instanceof TypeError ||
          (error instanceof Error && error.name === 'TimeoutError')
        )
      )
        throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, attempt * 500));
    }
  }
}
export async function collectAnpStatistics(
  db: DatabaseSession,
  values: { file?: string | undefined } = {},
) {
  const response = values.file
    ? null
    : await fetch(statisticsCatalog, { signal: AbortSignal.timeout(30_000) });
  if (response && !response.ok)
    throw new Error(`ANP catalog returned HTTP ${response.status}.`);
  const urls = response
    ? [
        ...new Set(
          [...(await response.text()).matchAll(/href="([^"]+\.xls[xb]?)"/gi)]
            .map((match) => new URL(match[1]!, statisticsCatalog).href)
            .filter((url) => url.startsWith(base)),
        ),
      ]
    : [];
  const files = values.file
    ? [{ name: basename(values.file), path: values.file, url: null }]
    : urls.map((url) => ({ name: basename(url), path: null, url }));
  if (!files.length)
    throw new Error('No official ANP statistics workbooks found.');
  const sourceCode = 'anp-lpc-statistics';
  await db
    .insert(dataSources)
    .values({
      code: sourceCode,
      institution: 'ANP',
      resourceName: 'Official LPC retail statistics',
      referenceUrl: statisticsCatalog,
      retrievalUrl: statisticsCatalog,
      attribution: 'ANP / Levantamento de Preços de Combustíveis (LPC)',
    })
    .onConflictDoNothing();
  const failures: Error[] = [];
  for (const file of files) {
    const [run] = await db
      .insert(importRuns)
      .values({
        sourceCode,
        resourceKey: file.name,
        status: 'RUNNING',
        scope: { ...importScope(), file: file.name, url: file.url },
        startedAt: sql`clock_timestamp()`,
      })
      .returning({ id: importRuns.id });
    try {
      const rows = await readStatistics(
        file.path ?? (await download(file.url!)),
      );
      const unique = new Map<string, (typeof rows)[number]>();
      const conflicts = new Map<string, typeof rows>();
      for (const row of rows) {
        const key = JSON.stringify([
          row.frequency,
          row.level,
          row.periodStart,
          row.state,
          row.location,
          row.product,
          row.unit,
        ]);
        const existing = unique.get(key);
        const alternatives = conflicts.get(key);
        if (alternatives) {
          alternatives.push(row);
          continue;
        }
        if (existing && JSON.stringify(existing) !== JSON.stringify(row)) {
          conflicts.set(key, [existing, row]);
          unique.delete(key);
          continue;
        }
        unique.set(key, row);
      }
      const records = [...unique.values()];
      await db.transaction(async (tx) => {
        let published = 0;
        for (let i = 0; i < records.length; i += 1000) {
          const result = await tx
            .insert(fuelStatistics)
            .values(
              records
                .slice(i, i + 1000)
                .map((row) => ({ ...row, importRunId: run!.id })),
            )
            .onConflictDoUpdate({
              target: [
                fuelStatistics.frequency,
                fuelStatistics.level,
                fuelStatistics.periodStart,
                fuelStatistics.state,
                fuelStatistics.location,
                fuelStatistics.product,
                fuelStatistics.unit,
              ],
              set: {
                periodEnd: sql`excluded.period_end`,
                mean: sql`excluded.mean`,
                minimum: sql`excluded.minimum`,
                maximum: sql`excluded.maximum`,
                sampleCount: sql`excluded.sample_count`,
                importRunId: run!.id,
              },
              setWhere: sql`(fuel_statistics.period_end,fuel_statistics.mean,fuel_statistics.minimum,fuel_statistics.maximum,fuel_statistics.sample_count) is distinct from (excluded.period_end,excluded.mean,excluded.minimum,excluded.maximum,excluded.sample_count)`,
            });
          published += result.rowCount ?? 0;
        }
        await tx
          .update(importRuns)
          .set({
            status: 'COMPLETED',
            recordsRead: rows.length,
            recordsPublished: published,
            recordsRejected: [...conflicts.values()].reduce(
              (total, rows) => total + rows.length,
              0,
            ),
            scope: sql`${importRuns.scope} || ${JSON.stringify({ conflicts: [...conflicts.values()] })}::jsonb`,
            finishedAt: sql`clock_timestamp()`,
          })
          .where(eq(importRuns.id, run!.id));
        currentLogger().info({
          event: 'import.file_published',
          job: 'anp-statistics',
          runId: run!.id,
          read: rows.length,
          published,
          conflictingKeys: conflicts.size,
        });
      });
    } catch (error) {
      await db
        .update(importRuns)
        .set({
          status: 'FAILED',
          failureCode: 'ANP_STATISTICS_IMPORT_FAILED',
          failureMessage:
            error instanceof Error
              ? error.message.slice(0, 300)
              : 'Workbook validation failed.',
          finishedAt: sql`clock_timestamp()`,
        })
        .where(eq(importRuns.id, run!.id));
      failures.push(
        new Error(`Could not import ${file.name}.`, { cause: error }),
      );
    }
  }
  if (failures.length)
    throw new AggregateError(
      failures,
      `Failed to import ${failures.length} ANP workbook(s).`,
    );
}

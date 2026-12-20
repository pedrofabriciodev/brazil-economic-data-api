import { once } from 'node:events';
import { mkdtemp, unlink, writeFile, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import { createApp } from '../../src/app.js';
import { createRateCounter } from '../../src/modules/access/rate-limits.js';
import { importAnpFile } from '../../src/modules/fuels/infrastructure/import-anp.js';
import { createFuelPriceReader } from '../../src/modules/fuels/infrastructure/read-fuel-prices.js';
import { runImportJob } from '../../src/modules/imports/run-import-job.js';
import {
  localTestDatabaseUrl,
  openIntegrationDatabase,
} from '../support/postgres.js';

const products = [
  'GASOLINA',
  'GASOLINA ADITIVADA',
  'ETANOL',
  'DIESEL',
  'DIESEL S10',
  'GNV',
  'GLP',
];
const header =
  'Regiao - Sigla;Estado - Sigla;Municipio;Revenda;CNPJ da Revenda;Nome da Rua;Numero Rua;Complemento;Bairro;Cep;Produto;Data da Coleta;Valor de Venda;Valor de Compra;Unidade de Medida;Bandeira';
const quota = { minute: 100_000, day: 1_000_000 };

function makeRelease(month: string) {
  const rows = [header];
  for (let retailer = 1; retailer <= 500; retailer++) {
    const cnpj = String(retailer).padStart(14, '0');
    for (let day = 1; day <= 28; day++) {
      const date = String(day).padStart(2, '0') + '/' + month + '/2025';
      for (const product of products) {
        const unit =
          product === 'GNV' ? 'm³' : product === 'GLP' ? '13 kg' : 'litro';
        rows.push(
          `SE;SP;SAO PAULO;Posto de Benchmark ${retailer};${cnpj};Avenida de Teste;${retailer};Loja 1;Centro;01000-000;${product};${date};5,${String(retailer % 100).padStart(2, '0')};;R$ / ${unit};Marca de Teste`,
        );
      }
    }
  }
  return rows.join('\n');
}

type Samples = { retailer: number[]; market: number[] };
function summarize(samples: Samples) {
  return Object.fromEntries(
    Object.entries(samples).map(([operation, times]) => {
      if (!times.length)
        throw new Error(`No samples collected for ${operation}.`);
      times.sort((a, b) => a - b);
      return [
        operation,
        {
          requests: times.length,
          p50Ms: Math.round(times[Math.ceil(times.length * 0.5) - 1]!),
          p95Ms: Math.round(times[Math.ceil(times.length * 0.95) - 1]!),
        },
      ];
    }),
  );
}

process.env.TEST_DATABASE_URL ??= localTestDatabaseUrl;
const directory = await mkdtemp(join(tmpdir(), 'anp-sizing-'));
const files: string[] = [];

try {
  const database = await openIntegrationDatabase();
  const { db, close } = database;
  try {
    for (const month of ['10', '11']) {
      const path = join(directory, month + '.csv');
      await writeFile(path, makeRelease(month));
      files.push(path);
    }
    async function load(month: string, path: string) {
      return runImportJob(database, 'anp-retail', 'manual', (session) =>
        importAnpFile(
          session,
          { path, name: month + '.csv' },
          {
            from: `2025-${month}-01`,
            to: `2025-${month}-30`,
          },
        ),
      );
    }
    async function relationSize() {
      const result = await db.execute<{ rows: number; bytes: number }>(sql`
        select count(*)::int as rows,
          pg_total_relation_size('fuel_price_revisions')::float8 as bytes
        from fuel_price_revisions
      `);
      return result.rows[0];
    }
    await load('10', files[0]!);
    const before = await relationSize();
    const app = createApp(
      undefined,
      undefined,
      undefined,
      undefined,
      createFuelPriceReader(db),
      undefined,
      {
        limits: {
          consume: createRateCounter(db),
          anonymous: quota,
          authenticated: quota,
        },
      },
    );
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const address = server.address();
      if (!address || typeof address === 'string')
        throw new Error('Expected a TCP address.');
      const origin = `http://127.0.0.1:${address.port}/api/v1/fuels/prices`;
      const dates = 'from=2025-10-01&to=2025-11-30&limit=50';
      async function read(operation: keyof Samples, samples: Samples) {
        const filters =
          operation === 'retailer'
            ? 'cnpj=00000000000001'
            : 'product=gasoline-c&state=SP&sort=price';
        const start = performance.now();
        const response = await fetch(`${origin}?${dates}&${filters}`, {
          signal: AbortSignal.timeout(10_000),
        });
        const body = (await response.json()) as { data?: unknown[] };
        if (!response.ok || body.data?.length !== 50) {
          throw new Error(
            `Unexpected benchmark response for ${operation} (HTTP ${response.status}).`,
          );
        }
        samples[operation].push(performance.now() - start);
      }
      const lanes = Array.from({ length: 8 }, (_, n) =>
        n % 2 === 0 ? ('retailer' as const) : ('market' as const),
      );
      const idle: Samples = { retailer: [], market: [] };
      await Promise.all(
        lanes.map(async (operation) => {
          for (let i = 0; i < 10; i++) await read(operation, idle);
        }),
      );
      const concurrent: Samples = { retailer: [], market: [] };
      let settled = false;
      const started = performance.now();
      const importing = load('11', files[1]!).finally(() => {
        settled = true;
      });
      const readers = lanes.map(async (operation) => {
        while (!settled) await read(operation, concurrent);
      });
      const results = await Promise.allSettled([importing, ...readers]);
      for (const result of results)
        if (result.status === 'rejected') throw result.reason;
      const after = await relationSize();
      if (before?.rows !== 98_000 || after?.rows !== 196_000)
        throw new Error('Unexpected benchmark row count.');
      console.log(
        JSON.stringify(
          {
            before,
            after,
            concurrentPhaseSeconds:
              Math.round((performance.now() - started) / 100) / 10,
            idle: summarize(idle),
            duringImport: summarize(concurrent),
          },
          null,
          2,
        ),
      );
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  } finally {
    await close();
  }
} finally {
  await Promise.all(files.map((file) => unlink(file)));
  await rmdir(directory);
}

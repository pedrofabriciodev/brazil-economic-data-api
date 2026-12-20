import { mkdtemp, writeFile, unlink, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'drizzle-orm';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import { createFuelPriceReader } from '../../src/modules/fuels/infrastructure/read-fuel-prices.js';
import { expect, it } from 'vitest';
import { createDatabase } from '../../src/shared/database/client.js';
import { importAnpFile } from '../../src/modules/fuels/infrastructure/import-anp.js';

const testUrl = process.env.TEST_DATABASE_URL;
const header =
  'Regiao - Sigla;Estado - Sigla;Municipio;Revenda;CNPJ da Revenda;Nome da Rua;Numero Rua;Complemento;Bairro;Cep;Produto;Data da Coleta;Valor de Venda;Valor de Compra;Unidade de Medida;Bandeira';
const products = [
  ['GASOLINA', 'litro'],
  ['GASOLINA ADITIVADA', 'litro'],
  ['ETANOL', 'litro'],
  ['DIESEL', 'litro'],
  ['DIESEL S10', 'litro'],
  ['GNV', 'm³'],
  ['GLP', '13 kg'],
];

it.skipIf(!testUrl)(
  'imports the seven ANP products, deduplicates releases and rolls back invalid or conflicting files',
  async () => {
    const { db, close } = createDatabase(testUrl!);
    const root = await mkdtemp(join(tmpdir(), 'anp-test-'));
    const name = 'release.csv';
    const path = join(root, name);
    const rollback = new Error('End of isolated ANP test');
    try {
      const rows = products.map(
        ([product, unit]) =>
          `NE;CE;FORTALEZA;"Posto; Teste";01.234.567/0001-90;Rua;1;;Bairro;60000-000;${product};11/11/2025;5,69;;R$ / ${unit};Bandeira`,
      );
      await writeFile(path, [header, ...rows].join('\r\n'), 'latin1');
      await expect(
        db.transaction(async (tx) => {
          const importFile = (accept = false) =>
            importAnpFile(
              tx,
              { path, name },
              { from: '2025-11-01', to: '2025-11-30' },
              accept,
            );
          expect((await importFile()).published).toBe(7);
          expect((await importFile()).published).toBe(0);
          await writeFile(
            path,
            [
              header,
              rows[0]!.replace('5,69', '5,79'),
              rows[1]!.replace('2025', '2024'),
            ].join('\n'),
          );
          await expect(importFile()).rejects.toThrow('overlapping prices');
          expect(
            (await tx.execute(sql`select 1 from fuel_price_revisions`)).rows,
          ).toHaveLength(7);
          expect((await importFile(true)).published).toBe(1);
          const api = request(
            createApp(
              undefined,
              undefined,
              undefined,
              undefined,
              createFuelPriceReader(tx),
            ),
          );
          const endpoint = '/api/v1/fuels/prices';
          const range = { from: '2025-11-01', to: '2025-11-30' };
          await api.get(endpoint).query({ sort: 'price' }).expect(400);
          const current = await api
            .get(endpoint)
            .query({
              ...range,
              name: 'Posto;',
              cnpj: '01234567000190',
              state: 'CE',
              municipality: 'Fortaleza',
              product: 'gasoline-c',
              sort: 'price',
            })
            .expect(200);
          expect(current.body.data).toMatchObject([
            { price: '5.79', date: '2025-11-11', unit: 'BRL/L' },
          ]);
          const first = await api
            .get(endpoint)
            .query({ ...range, limit: 1 })
            .expect(200);
          expect(first.body.data).toHaveLength(1);
          const next = await api
            .get(endpoint)
            .query({ ...range, limit: 1, after: first.body.nextAfter })
            .expect(200);
          expect(next.body.data).toHaveLength(1);
          expect(next.body.data[0].product).not.toBe(
            first.body.data[0].product,
          );
          const result = await tx.execute(
            sql`select cnpj,product,unit,price::text from fuel_price_revisions where product in ('gnv','glp-p13','gasoline-c') order by product,revision`,
          );
          expect(result.rows).toEqual([
            {
              cnpj: '01234567000190',
              product: 'gasoline-c',
              unit: 'BRL/L',
              price: '5.69',
            },
            {
              cnpj: '01234567000190',
              product: 'gasoline-c',
              unit: 'BRL/L',
              price: '5.79',
            },
            {
              cnpj: '01234567000190',
              product: 'glp-p13',
              unit: 'BRL/13kg',
              price: '5.69',
            },
            {
              cnpj: '01234567000190',
              product: 'gnv',
              unit: 'BRL/m3',
              price: '5.69',
            },
          ]);
          await writeFile(path, [header, ...rows, 'broken'].join('\n'));
          await expect(importFile()).rejects.toThrow();
          expect(
            (await tx.execute(sql`select 1 from fuel_price_revisions`)).rows,
          ).toHaveLength(8);
          throw rollback;
        }),
      ).rejects.toBe(rollback);
    } finally {
      await close();
      await unlink(path);
      await rmdir(root);
    }
  },
);

import { Readable } from 'node:stream';
import { expect, it, vi } from 'vitest';
import { readAnpCsv } from './anp-csv.js';

const header =
  'Regiao - Sigla;Estado - Sigla;Municipio;Revenda;CNPJ da Revenda;Nome da Rua;Numero Rua;Complemento;Bairro;Cep;Produto;Data da Coleta;Valor de Venda;Valor de Compra;Unidade de Medida;Bandeira';
const row =
  'NE;CE;FORTALEZA;"Revenda; Ceará";01.234.567/0001-90;Rua;1;;Bairro;60000-000;GNV;11/11/2025;5,690;;R$ / m³;Bandeira';
it('reads historical encoding, quoted semicolons and decimal prices', async () => {
  const consume = vi.fn();
  const bytes = Buffer.from(header + '\r\n' + row, 'latin1');
  await readAnpCsv(
    Readable.from([bytes.subarray(0, 100), bytes.subarray(100)]),
    'windows-1252',
    consume,
  );
  expect(consume).toHaveBeenCalledWith(
    expect.objectContaining({
      cnpj: '01234567000190',
      product: 'gnv',
      unit: 'BRL/m3',
      price: '5.690',
      surveyDate: '2025-11-11',
      retailer: expect.objectContaining({ name: 'Revenda; Ceará' }),
    }),
  );
});
it('rejects an incompatible price unit', async () => {
  await expect(
    readAnpCsv(
      Readable.from([Buffer.from(header + '\n' + row.replace('m³', 'litro'))]),
      'utf-8',
      vi.fn(),
    ),
  ).rejects.toThrow('line 2');
});

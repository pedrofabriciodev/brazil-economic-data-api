import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parse } from 'csv-parse';
import { z } from 'zod';

const fields = [
  'Regiao - Sigla',
  'Estado - Sigla',
  'Municipio',
  'Revenda',
  'CNPJ da Revenda',
  'Nome da Rua',
  'Numero Rua',
  'Complemento',
  'Bairro',
  'Cep',
  'Produto',
  'Data da Coleta',
  'Valor de Venda',
  'Valor de Compra',
  'Unidade de Medida',
  'Bandeira',
] as const;
type Row = Record<(typeof fields)[number], string>;
function normalized(text: string) {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}
const products = new Map([
  ['GASOLINA', 'gasoline-c'],
  ['GASOLINA COMUM', 'gasoline-c'],
  ['GASOLINA ADITIVADA', 'gasoline-c-additive'],
  ['ETANOL', 'ethanol'],
  ['ETANOL HIDRATADO', 'ethanol'],
  ['DIESEL', 'diesel-s500'],
  ['DIESEL S500', 'diesel-s500'],
  ['DIESEL S-500', 'diesel-s500'],
  ['DIESEL S10', 'diesel-s10'],
  ['DIESEL S-10', 'diesel-s10'],
  ['GNV', 'gnv'],
  ['GLP', 'glp-p13'],
  ['GLP P13', 'glp-p13'],
]);
const states = new Set(
  'AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(
    ' ',
  ),
);

function survey(row: Row) {
  const cnpj = row['CNPJ da Revenda'].replace(/[.\-/]/g, '');
  const surveyDate = row['Data da Coleta'].split('/').reverse().join('-');
  const price = row['Valor de Venda'].replace(',', '.');
  const product = products.get(normalized(row.Produto));
  const unit =
    product === 'glp-p13' ? 'BRL/13kg' : product === 'gnv' ? 'BRL/m3' : 'BRL/L';
  const sourceUnit = normalized(row['Unidade de Medida']).replace(/\s/g, '');
  const validUnits = {
    'BRL/13kg': ['R$/13KG'],
    'BRL/m3': ['R$/M3'],
    'BRL/L': ['R$/LITRO', 'R$/L'],
  };
  const state = normalized(row['Estado - Sigla']);
  if (
    !/^[0-9]{14}$/.test(cnpj) ||
    !/^\d{2}\/\d{2}\/\d{4}$/.test(row['Data da Coleta']) ||
    !z.iso.date().safeParse(surveyDate).success ||
    !/^\d{1,8}(\.\d{1,10})?$/.test(price) ||
    Number(price) <= 0 ||
    !product ||
    !validUnits[unit].includes(sourceUnit) ||
    !states.has(state) ||
    !row.Municipio ||
    !row.Revenda
  ) {
    throw new Error(
      'Invalid ANP survey identity, product, unit, location, date or sale price.',
    );
  }
  return {
    cnpj,
    surveyDate,
    price,
    product,
    unit,
    state,
    municipality: normalized(row.Municipio),
    retailer: {
      name: row.Revenda,
      region: row['Regiao - Sigla'],
      street: row['Nome da Rua'],
      number: row['Numero Rua'],
      complement: row.Complemento,
      neighborhood: row.Bairro,
      postalCode: row.Cep,
      brand: row.Bandeira,
    },
  };
}
export type FuelSurvey = ReturnType<typeof survey>;

export async function readAnpCsv(
  input: Readable,
  encoding: string,
  consume: (row: FuelSurvey) => Promise<void>,
) {
  const parser = parse({
    delimiter: ';',
    trim: true,
    skip_empty_lines: true,
    max_record_size: 64 * 1024,
    relax_quotes: true,
    info: true,
    columns(headers: string[]) {
      const columns = headers.map((header) =>
        fields.find((field) => normalized(field) === normalized(header)),
      );
      if (
        columns.length !== fields.length ||
        columns.includes(undefined) ||
        new Set(columns).size !== fields.length
      )
        throw new Error('Unexpected ANP CSV header.');
      return columns;
    },
  });
  const decoder = new TextDecoder(encoding, { fatal: true });
  await pipeline(
    input,
    async function* (chunks) {
      for await (const chunk of chunks)
        yield decoder.decode(chunk, { stream: true });
      yield decoder.decode();
    },
    parser,
    async (records) => {
      for await (const { record, info } of records as AsyncIterable<{
        record: Row;
        info: { lines: number };
      }>) {
        let value: FuelSurvey;
        try {
          value = survey(record);
        } catch (cause) {
          throw new Error(`Invalid survey at CSV line ${info.lines}.`, {
            cause,
          });
        }
        await consume(value);
      }
    },
  );
}

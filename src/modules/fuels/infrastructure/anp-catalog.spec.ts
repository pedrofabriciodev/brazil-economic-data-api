import { expect, it } from 'vitest';
import { selectAnpReleases } from './anp-catalog.js';

const base =
  'https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/';
it('selects partial semester archives and newer monthly releases', () => {
  const links = [
    'dsas/ca/ca-2023-01.zip',
    'dsas/glp/glp-2023-01.csv',
    'dsan/2023/03-glp.csv',
    'dsan/2023/07-glp.csv',
    'dsan/2022/12-glp.csv',
  ]
    .map((path) => `<a href="${base}${path}">Release</a>`)
    .join('\n');
  expect(
    selectAnpReleases(links, '2023-03-09', '2023-07-03').map((entry) =>
      entry.url.slice(base.length),
    ),
  ).toEqual([
    'dsas/ca/ca-2023-01.zip',
    'dsas/glp/glp-2023-01.csv',
    'dsan/2023/07-glp.csv',
  ]);
  expect(() =>
    selectAnpReleases('<html></html>', '2023-01-01', '2023-01-31'),
  ).toThrow('No recognized ANP releases');
});

# Data sources

**Official English version** · [Português para consulta](data-sources.pt-BR.md) · [Requirements](requirements.md)

## 1. Overview

F0.2 records evidence from official sources and decisions for the planned integrations. Examples reflect the samples inspected in December 2026. Coverage changes over time.

## 2. Validation criteria

For each series, verify its definition, identifier, unit, geography, frequency and history. Check sample responses, missing values, publication dates, revisions, access limits and reuse terms. Record uncertainties before implementing the adapter.

## 3. IBGE

### 3.1. Source

The Instituto Brasileiro de Geografia e Estatística (IBGE) publishes IPCA data through SIDRA. RF-11 covers the national monthly percentage change.

### 3.2. API

The Aggregates API v3 returned JSON over HTTPS GET without credentials in the tested requests. Base URL is `https://servicodados.ibge.gov.br/api/v3/agregados/1737`.

### 3.3. Series selection

Table `1737`, variable `63`, unit `%`, territorial level `N1`, locality `1` (Brazil). The same table also provides the index level (2266) and cumulative changes over three months (2263), six months (2264), the year to date (69) and twelve months (2265). Select by ID regardless of array order.

### 3.4. Verified endpoints

- [Metadata](https://servicodados.ibge.gov.br/api/v3/agregados/1737/metadados) — table coverage, variables and units.
- [Periods](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos) — month identifiers, labels and modification dates.
- [January–March 2024](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/202401%7C202402%7C202403/variaveis/63?localidades=N1%5Ball%5D) — separate months with `%7C` and encode `N1[all]` as `N1%5Ball%5D`.

### 3.5. Response structure

The raw observations response is an array. For the matching variable and locality, read `resultados[].series[].serie`. The following excerpt contains monthly percentage values as strings.

```json
{
  "202401": "0.42",
  "202402": "0.83",
  "202403": "0.16"
}
```

Variable IDs appeared as numbers in metadata and strings in observations. The PowerShell display wrapper (`value`, `Count`) is external to the API payload.

### 3.6. Historical coverage

The snapshot listed 564 table periods from December 1979 through November 2026. Variable 63 returned `"..."` for December 1979 and `"6.62"` for January 1980, the first numeric month observed. Check coverage dynamically. Table period counts do not guarantee numeric observations for every variable.

### 3.7. Normalization

- Validate month keys as `YYYYMM`. Preserve decimal precision and negative values such as `-0.36` in August 2022. Keep zero distinct from missing data (RN-11 and RN-12).
- Record nonnumeric markers for investigation. Never coerce them to zero or overwrite an existing numeric value with a marker.
- The [two-month sample](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/197912%7C198001/variaveis/63?localidades=N1%5Ball%5D) returned an empty unit. Use the verified metadata unit for variable 63 and flag conflicting units.

### 3.8. Approved synchronization strategy

1. Import the initial history in batches. Schedule subsequent collections according to the IBGE release calendar.
2. Compare each period's `id` and `modificacao` with the last successful import. Fetch new periods and recheck changed dates. Parse `DD/MM/YYYY` as a date without inferring a time.
3. Compare validated values with the current version. Insert new observations, version changes and update only synchronization metadata for identical values.
4. Advance synchronization state only after the batch succeeds. Preserve published data on failure and allow safe retries (RF-04, RF-25).
5. Periodically reconcile the full series to detect changes missed by the date check. The reconciliation interval remains open.

### 3.9. Revisions and temporal queries

IBGE excludes IPCA from scheduled statistical revisions. In the sample, 342 of 564 periods shared the modification date 2008-07-10. This date alone establishes neither publication time nor a value change. The reason for the shared date is unknown.

Use successful collection time for `asOf` (RN-07 and RN-10). Importing a historical month today establishes coverage from today's successful collection. Test revisions with synthetic values.

### 3.10. Reuse and attribution

Credit IBGE, SIDRA table 1737 and variable 63. Link to the table. The federal open data framework addresses reuse and third-party rights. Verify service-specific terms before release.

### 3.11. Open questions

Confirm request and batch limits, service terms, the official meaning of special markers and which events update `modificacao`.

### 3.12. Official references

- [IBGE — SIDRA 1737](https://sidra.ibge.gov.br/tabela/1737)
- [IBGE — IPCA](https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9256-ipca.html)
- [IBGE — Política de revisão de dados](https://www.ibge.gov.br/component/rsfiles/download-file/files.html?Itemid=7413&path=novoportal%252Fcodigos_e_principios%252Fpolitica_revisao_dados.pdf)
- [Decreto nº 8.777/2016, art. 4º](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8777.htm)

## 4. Banco Central do Brasil

### 4.1. Selic (RF-12)

Both SGS series are daily percentages per year, with different observation calendars.

- [SGS 432](https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom) — Copom target since 1999-03-05.
- [SGS 1178](https://dadosabertos.bcb.gov.br/dataset/1178-taxa-de-juros---selic-anualizada-base-252) — effective rate annualized on a 252-business-day basis since 1986-06-04.

GET `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{id}/dados` with `formato=json`, `dataInicial` and `dataFinal` in `DD/MM/YYYY`. Split daily history into intervals of at most ten years. Parse the array's `data` and decimal string `valor` using the requested series definition.

From 2024-01-30 to 2024-02-05, [432](https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=30/01/2024&dataFinal=05/02/2024) returned seven observations and [1178](https://api.bcb.gov.br/dados/serie/bcdata.sgs.1178/dados?formato=json&dataInicial=30/01/2024&dataFinal=05/02/2024) returned five. The weekend alone produced HTTP 404 with `Value(s) not found` for 1178. Check the message and calendar before treating a gap as expected. Other observed responses included HTTP 400 for invalid or reversed dates and HTTP 406 for an excessive interval.

### 4.2. USD/BRL (RF-13, RF-34, RF-35)

Collect both rates in BRL per USD starting with the first available quote from [1994-07-01](https://www.bcb.gov.br/controleinflacao/30anosreal), when the real entered circulation. The [closing series](https://dadosabertos.bcb.gov.br/dataset/dolar-americano-usd-todos-os-boletins-diarios) predates the real. Since 2011-07-01 the closing rates average four daily surveys. Intraday coverage depends on the [available bulletins](https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios).

Olinda PTAX v1 uses OData. Request dates use `MM-DD-YYYY`. Read numeric `cotacaoCompra` and `cotacaoVenda` from the `value` array. Preserve the fractional seconds of `dataHoraCotacao`. The sample includes no timezone offset.

- [CotacaoDolarPeriodo](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo%28dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao%29?@dataInicial=%2702-02-2024%27&@dataFinalCotacao=%2702-05-2024%27&$format=json) — daily closes. A separate Saturday query using `CotacaoDolarDia` returned HTTP 200 with an empty array.
- [CotacaoMoedaDia](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaDia%28moeda=@moeda,dataCotacao=@dataCotacao%29?@moeda=%27USD%27&@dataCotacao=%2702-05-2024%27&$format=json) — USD on 2024-02-05. Preserve `tipoBoletim`. The five observations below include the same closing quote as the daily endpoint. Count that close once.

| Source time | Bulletin | Buy | Sell |
|---|---|---:|---:|
| 10:09:29.277 | Abertura | 4.99560 | 4.99620 |
| 11:11:28.083 | Intermediário | 4.99720 | 4.99780 |
| 12:11:27.296 | Intermediário | 5.01620 | 5.01680 |
| 13:56:02.35 | Intermediário | 5.00980 | 5.01040 |
| 13:56:02.361 | Fechamento PTAX | 5.00470 | 5.00530 |

### 4.3. Approved synchronization strategy

After the initial backfill, collect new data and recheck a configurable rolling window relative to the last successful collection for each series. Compare each observation with its current version. Advance the checkpoint only after success. Periodically reconcile older history to detect changes outside the window. Keep quotation time separate from collection time for `asOf`.

### 4.4. Reuse and open questions

The BCB catalogs list ODbL. Credit the source and link the license. Before publication, assess attribution, share-alike and access requirements for any derivative database under [ODbL §§ 4.2–4.6](https://opendatacommons.org/licenses/odbl/1-0/index.html).

Confirm revision policies for each series, PTAX timezone, earliest intraday coverage, service quotas, collection schedules, window sizes and reconciliation intervals.

## 5. ANP

### 5.1. Scope and coverage (RF-14, RF-15, RF-36–RF-41)

The [ANP weekly survey](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis) covers selected retailers. Show the survey date with every price. A missing survey does not establish whether the product was available. Initially load five years of individual observations by survey date and preserve the accumulated history. Import all available [weekly and monthly aggregates](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/serie-historica-do-levantamento-de-precos) by product and geographic scope.

### 5.2. Individual observations

The three November 2026 CSV files contained 90,998 data rows. Each had 16 columns, UTF-8 with BOM, semicolon delimiters, decimal commas and dates in `DD/MM/YYYY`. Validate each historical layout against the [field definitions](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/metadados-serie-historica-precos-combustiveis-1.pdf). Some semester archives use ZIP.

| Source label | Retail unit | Rows |
|---|---|---:|
| GASOLINA | R$/L | 20124 |
| GASOLINA ADITIVADA | R$/L | 15452 |
| ETANOL | R$/L | 17170 |
| DIESEL | R$/L | 8204 |
| DIESEL S10 | R$/L | 13913 |
| GNV | R$/m³ | 1594 |
| GLP | R$/13 kg | 14541 |

The 2026 municipal workbooks identify current ordinary diesel as diesel B S500. Verify older labels by period. Use `Valor de Venda` for retail prices. All sampled `Valor de Compra` fields were empty. Preserve CNPJ as text, including leading zeros.

### 5.3. Identity and retries

Within each CSV, the combination of CNPJ without punctuation, product and survey date was unique. This is a candidate key pending checks across older files and overlapping releases. For example, a monthly file and a semester archive may cover the same survey. Keep file provenance, deduplicate identical observations and investigate conflicting prices before treating them as corrections. Use API collection time for version history (RN-19).

### 5.4. Official aggregates

Both municipal XLSX samples contain report notes before the column labels. Locate headers by name. Both report geography, product, sample count, unit, mean, standard deviation, minimum and maximum retail prices.

- [Weekly, 2026](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/semanal/semanal-municipios-2026.xlsx) — 14 columns. Keep both start and end dates.
- [Monthly, 2026](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/mensal/mensal-municipios-desde-jan2026.xlsx) — 18 columns. Use the reference month and distinguish retail from distribution statistics.

[ANP methodology](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/serie-historica-do-levantamento-de-precos) specifies simple means through 2004-10-30. Since then, municipal means remain simple while state, regional and national means use sales weights. Preserve published figures at each level. Keep frequency, reference period, geographic level and location, product, unit and measure distinct.

### 5.5. Attribution and remaining checks

Credit ANP and the Levantamento de Preços de Combustíveis (LPC), linking each dataset and release. The [federal open data decree](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8777.htm) addresses reuse and third-party rights. The portal footer lists CC BY-ND 3.0 for site content. Confirm the terms specific to redistributing normalized datasets before publication. Verify historical file layouts, coverage by product and location, and the source's correction process before implementation.

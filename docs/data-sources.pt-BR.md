# Fontes de dados

**Versão para consulta** · [Versão oficial em inglês](data-sources.md) · [Requisitos](requirements.pt-BR.md)

## 1. Visão geral

A F0.2 registra evidências das fontes oficiais e decisões para as integrações planejadas. Os exemplos refletem as amostras examinadas em dezembro de 2026. A cobertura muda com o tempo.

## 2. Critérios de validação

Para cada série, verificar definição, identificador, unidade, abrangência, frequência e histórico. Conferir respostas reais, valores ausentes, datas de divulgação, revisões, limites de acesso e condições de reutilização. Registrar incertezas antes de implementar o adaptador.

## 3. IBGE

### 3.1. Fonte

O Instituto Brasileiro de Geografia e Estatística (IBGE) publica dados do IPCA pelo SIDRA. O RF-11 abrange a variação percentual mensal nacional.

### 3.2. API

A API de Agregados v3 retornou JSON em consultas GET via HTTPS sem credenciais nos testes. A URL base é `https://servicodados.ibge.gov.br/api/v3/agregados/1737`.

### 3.3. Seleção da série

Tabela `1737`, variável `63`, unidade `%`, nível territorial `N1`, localidade `1` (Brasil). A tabela também contém o número-índice (2266) e as variações acumuladas em três meses (2263), seis meses (2264), no ano (69) e em doze meses (2265). Selecionar pelo identificador independentemente da ordem no array.

### 3.4. Endpoints verificados

- [Metadados](https://servicodados.ibge.gov.br/api/v3/agregados/1737/metadados) — cobertura da tabela, variáveis e unidades.
- [Períodos](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos) — identificadores mensais, descrições e datas de modificação.
- [Janeiro a março de 2024](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/202401%7C202402%7C202403/variaveis/63?localidades=N1%5Ball%5D) — separar meses com `%7C` e codificar `N1[all]` como `N1%5Ball%5D`.

### 3.5. Estrutura da resposta

A resposta bruta de observações é um array. Para a variável e a localidade selecionadas, ler `resultados[].series[].serie`. O trecho abaixo contém valores percentuais mensais como texto.

```json
{
  "202401": "0.42",
  "202402": "0.83",
  "202403": "0.16"
}
```

Os identificadores de variável apareceram como números nos metadados e texto nas observações. O PowerShell acrescentou `value` e `Count` ao exibir o resultado.

### 3.6. Cobertura histórica

A consulta listou 564 períodos da tabela entre dezembro de 1979 e novembro de 2026. A variável 63 retornou `"..."` em dezembro de 1979 e `"6.62"` em janeiro de 1980, primeiro mês numérico observado. Consultar a cobertura dinamicamente. A contagem de períodos da tabela não garante observações numéricas para todas as variáveis.

### 3.7. Normalização

- Validar as chaves mensais como `AAAAMM`. Preservar a precisão decimal e valores negativos como `-0.36` em agosto de 2022. Distinguir zero de dado ausente (RN-11 e RN-12).
- Registrar marcadores não numéricos para investigação. Nunca convertê-los em zero nem substituir um valor numérico existente por um marcador.
- A [amostra de dois meses](https://servicodados.ibge.gov.br/api/v3/agregados/1737/periodos/197912%7C198001/variaveis/63?localidades=N1%5Ball%5D) retornou unidade vazia. Usar a unidade confirmada nos metadados da variável 63 e sinalizar divergências.

### 3.8. Estratégia de sincronização aprovada

1. Importar o histórico inicial em lotes. Agendar as coletas seguintes conforme o calendário de divulgação do IBGE.
2. Comparar `id` e `modificacao` de cada período com a última importação bem-sucedida. Buscar períodos novos e rever os que mudaram de data. Interpretar `DD/MM/AAAA` como data sem inferir horário.
3. Comparar valores validados com a versão vigente. Inserir novas observações, versionar mudanças e atualizar apenas os metadados de sincronização para valores idênticos.
4. Avançar o controle de sincronização apenas após o sucesso do lote. Preservar os dados publicados em caso de falha e permitir novas tentativas seguras (RF-04, RF-25).
5. Reconciliar periodicamente a série completa para detectar mudanças que a verificação de datas possa deixar passar. O intervalo de reconciliação permanece em aberto.

### 3.9. Revisões e consultas temporais

O IBGE exclui o IPCA das revisões estatísticas programadas. Na amostra, 342 dos 564 períodos compartilhavam a data de modificação 10/07/2008. A data isolada não comprova publicação nem mudança de valor. A causa dessa coincidência é desconhecida.

Usar o instante de coleta bem-sucedida para `asOf` (RN-07 e RN-10). Ao importar hoje um mês histórico pela primeira vez, a cobertura de versões começa na coleta bem-sucedida de hoje. Testar revisões com valores fictícios.

### 3.10. Reutilização e atribuição

Creditar o IBGE, a tabela SIDRA 1737 e a variável 63. Incluir o link da tabela. A política federal de dados abertos trata da reutilização e dos direitos de terceiros. Verificar condições específicas do serviço antes da publicação.

### 3.11. Questões pendentes

Confirmar limites de requisições e tamanho de lote, termos do serviço, significado oficial dos marcadores especiais e eventos que atualizam `modificacao`.

### 3.12. Referências oficiais

- [IBGE — SIDRA 1737](https://sidra.ibge.gov.br/tabela/1737)
- [IBGE — IPCA](https://www.ibge.gov.br/estatisticas/economicas/precos-e-custos/9256-ipca.html)
- [IBGE — Política de revisão de dados](https://www.ibge.gov.br/component/rsfiles/download-file/files.html?Itemid=7413&path=novoportal%252Fcodigos_e_principios%252Fpolitica_revisao_dados.pdf)
- [Decreto nº 8.777/2016, art. 4º](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8777.htm)

## 4. Banco Central do Brasil

### 4.1. Selic (RF-12)

Ambas as séries do SGS são diárias e expressas em percentual ao ano, com calendários de observação distintos.

- [SGS 432](https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom) — meta do Copom desde 05/03/1999.
- [SGS 1178](https://dadosabertos.bcb.gov.br/dataset/1178-taxa-de-juros---selic-anualizada-base-252) — taxa efetiva anualizada com base em 252 dias úteis desde 04/06/1986.

Consultar via GET `https://api.bcb.gov.br/dados/serie/bcdata.sgs.{id}/dados` com `formato=json`, `dataInicial` e `dataFinal` em `DD/MM/AAAA`. Dividir o histórico diário em intervalos de até dez anos. Interpretar `data` e o texto decimal `valor` de cada item do array conforme a série consultada.

De 30/01/2024 a 05/02/2024, a [432](https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados?formato=json&dataInicial=30/01/2024&dataFinal=05/02/2024) retornou sete observações e a [1178](https://api.bcb.gov.br/dados/serie/bcdata.sgs.1178/dados?formato=json&dataInicial=30/01/2024&dataFinal=05/02/2024) retornou cinco. O fim de semana isolado gerou HTTP 404 com `Value(s) not found` na 1178. Conferir mensagem e calendário antes de classificar a lacuna como esperada. Outros retornos observados incluem HTTP 400 para datas inválidas ou invertidas e HTTP 406 para intervalo excessivo.

### 4.2. USD/BRL (RF-13, RF-34, RF-35)

Coletar ambas as taxas em reais por dólar desde a primeira cotação disponível a partir de [01/07/1994](https://www.bcb.gov.br/controleinflacao/30anosreal), início da circulação do real. A [série de fechamento](https://dadosabertos.bcb.gov.br/dataset/dolar-americano-usd-todos-os-boletins-diarios) antecede o real. Desde 01/07/2011 as taxas de fechamento correspondem às médias de quatro consultas diárias. A cobertura intradiária depende dos [boletins disponíveis](https://dadosabertos.bcb.gov.br/dataset/taxas-de-cambio-todos-os-boletins-diarios).

O serviço Olinda PTAX v1 usa OData. As datas de consulta seguem `MM-DD-AAAA`. Ler os números `cotacaoCompra` e `cotacaoVenda` no array `value`. Preservar as frações de segundo de `dataHoraCotacao`. A amostra omite o deslocamento de fuso horário.

- [CotacaoDolarPeriodo](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo%28dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao%29?@dataInicial=%2702-02-2024%27&@dataFinalCotacao=%2702-05-2024%27&$format=json) — fechamentos diários. Uma consulta isolada de sábado via `CotacaoDolarDia` retornou HTTP 200 com array vazio.
- [CotacaoMoedaDia](https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoMoedaDia%28moeda=@moeda,dataCotacao=@dataCotacao%29?@moeda=%27USD%27&@dataCotacao=%2702-05-2024%27&$format=json) — USD em 05/02/2024. Preservar `tipoBoletim`. As cinco observações abaixo incluem o mesmo fechamento do endpoint diário. Contabilizar esse fechamento uma única vez.

| Hora da fonte | Boletim | Compra | Venda |
|---|---|---:|---:|
| 10:09:29.277 | Abertura | 4.99560 | 4.99620 |
| 11:11:28.083 | Intermediário | 4.99720 | 4.99780 |
| 12:11:27.296 | Intermediário | 5.01620 | 5.01680 |
| 13:56:02.35 | Intermediário | 5.00980 | 5.01040 |
| 13:56:02.361 | Fechamento PTAX | 5.00470 | 5.00530 |

### 4.3. Estratégia de sincronização aprovada

Após a carga inicial, coletar dados novos e rever uma janela móvel configurável a partir da última coleta bem-sucedida de cada série. Comparar cada observação com a versão vigente. Atualizar o controle de sincronização somente após sucesso. Reconciliar periodicamente o histórico anterior para detectar mudanças fora da janela. Distinguir o horário da cotação do instante de coleta usado em `asOf`.

### 4.4. Reutilização e questões pendentes

Os catálogos do BCB indicam ODbL. Creditar a fonte e incluir o link da licença. Antes da publicação, avaliar as obrigações de atribuição, compartilhamento sob a mesma licença e acesso a eventuais bases derivadas conforme a [ODbL, seções 4.2 a 4.6](https://opendatacommons.org/licenses/odbl/1-0/index.html).

Confirmar políticas de revisão por série, fuso da PTAX, início da cobertura intradiária, cotas dos serviços, horários de coleta, tamanhos das janelas e intervalos de reconciliação.

## 5. ANP

### 5.1. Escopo e cobertura (RF-14, RF-15, RF-36–RF-41)

O [levantamento semanal da ANP](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis) abrange revendas pesquisadas. Exibir a data da pesquisa com cada preço. A ausência de pesquisa não determina a disponibilidade do produto. Carregar inicialmente cinco anos de observações individuais por data da pesquisa e preservar o histórico acumulado. Importar todo o histórico disponível de [agregados semanais e mensais](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/serie-historica-do-levantamento-de-precos) por produto e abrangência geográfica.

### 5.2. Observações individuais

Os três CSVs de novembro de 2026 continham 90.998 linhas de dados. Cada arquivo tinha 16 colunas, UTF-8 com BOM, delimitador ponto e vírgula, vírgula decimal e datas em `DD/MM/AAAA`. Conferir cada formato histórico com o [dicionário de campos](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/arquivos/shpc/metadados-serie-historica-precos-combustiveis-1.pdf). Alguns arquivos semestrais usam ZIP.

| Rótulo da fonte | Unidade de venda | Linhas |
|---|---|---:|
| GASOLINA | R$/L | 20124 |
| GASOLINA ADITIVADA | R$/L | 15452 |
| ETANOL | R$/L | 17170 |
| DIESEL | R$/L | 8204 |
| DIESEL S10 | R$/L | 13913 |
| GNV | R$/m³ | 1594 |
| GLP | R$/13 kg | 14541 |

As planilhas municipais de 2026 identificam o óleo diesel comum atual como diesel B S500. Validar rótulos antigos por período. Usar `Valor de Venda` para preços de revenda. Todos os campos `Valor de Compra` da amostra estavam vazios. Preservar o CNPJ como texto, inclusive os zeros iniciais.

### 5.3. Identificação e reprocessamento

Em cada CSV, a combinação de CNPJ sem pontuação, produto e data da pesquisa foi única. Essa chave candidata depende de testes com períodos antigos e publicações sobrepostas. Um arquivo mensal e um semestral podem incluir a mesma pesquisa. Preservar a origem dos arquivos, deduplicar observações idênticas e investigar preços conflitantes antes de tratá-los como correções. Usar o instante da coleta pela API para o histórico de versões (RN-19).

### 5.4. Agregados oficiais

As duas amostras municipais em XLSX contêm notas antes dos títulos das colunas. Localizar cabeçalhos pelos nomes. Ambas informam localização, produto, tamanho da amostra, unidade, média, desvio padrão, mínimo e máximo de revenda.

- [Semanal, 2026](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/semanal/semanal-municipios-2026.xlsx) — 14 colunas. Preservar data inicial e final.
- [Mensal, 2026](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/shlp/mensal/mensal-municipios-desde-jan2026.xlsx) — 18 colunas. Usar o mês de referência e distinguir estatísticas de revenda das de distribuição.

A [metodologia da ANP](https://www.gov.br/anp/pt-br/assuntos/precos-e-defesa-da-concorrencia/precos/precos-revenda-e-de-distribuicao-combustiveis/serie-historica-do-levantamento-de-precos) informa médias simples até 30/10/2004. Desde então, as médias municipais continuam simples e as estaduais, regionais e nacionais usam ponderação por vendas. Preservar os valores publicados em cada nível. Distinguir frequência, período de referência, nível geográfico e localidade, produto, unidade e medida.

### 5.5. Atribuição e verificações pendentes

Creditar a ANP e o Levantamento de Preços de Combustíveis (LPC), com links para cada conjunto e publicação. O [decreto federal de dados abertos](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2016/decreto/d8777.htm) trata da reutilização e dos direitos de terceiros. O rodapé do portal indica CC BY-ND 3.0 para o conteúdo do site. Confirmar as condições específicas de redistribuição dos dados normalizados antes da publicação. Verificar formatos históricos, cobertura por produto e localidade e processo de correção da fonte antes da implementação.

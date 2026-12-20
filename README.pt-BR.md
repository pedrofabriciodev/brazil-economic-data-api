# Brazil Economic Data API

[English — versão oficial](README.md)

Projeto de API REST de código aberto para consultar dados econômicos oficiais do Brasil. A API permitirá consultar os valores mais recentes, explorar séries históricas e identificar a fonte de cada resultado.

**Status: em desenvolvimento.** Clone o repositório, execute a API localmente com PostgreSQL e explore as rotas no Swagger UI em `/api/docs`. A coleta agendada e as chaves opcionais verificadas por e-mail já estão disponíveis para uso local. Uma instância online é opcional e depende de um plano gratuito.

### Consultar o IPCA mensal localmente

Importe o IPCA com `npm run import:ipca` e consulte `/api/v1/indicators/ipca-monthly/observations` para obter o mês mais recente no banco. Use `?from=2024-01-01&to=2024-03-01` para consultar janeiro a março. O intervalo inclui o primeiro dia de cada mês de referência. Adicione `asOf=2025-01-01` para selecionar revisões coletadas até o fim desse dia em UTC. A resposta inclui `lastSuccessfulUpdate` e `revisionCoverageStart`, inclusive quando a lista está vazia.

O hist?rico usa ordem cronol?gica e aceita at? 3.660 dias por consulta. Use `limit` (1 a 366, padr?o 100) e passe `nextAfter` como `after` com os mesmos filtros. Um cursor nulo indica a ?ltima p?gina. Mantenha o mesmo `asOf` entre as p?ginas para fixar o corte de revis?es. No IPCA, `from`, `to` e `after` devem ser o primeiro dia do m?s. Filtros inv?lidos retornam HTTP 400 com `INVALID_QUERY`.

### Consultar a Selic localmente

`GET /api/v1/indicators` lista as séries cadastradas com definição, unidade, frequência, atribuição da fonte e filtros aceitos na consulta de observações. Um banco com as migrations aplicadas e sem séries cadastradas retorna `{"data":[]}`.

Com os dados importados, execute `npm run dev` e use a porta exibida pelo servidor:

```powershell
curl.exe "http://127.0.0.1:3000/api/v1/indicators/selic-target/observations"
curl.exe "http://127.0.0.1:3000/api/v1/indicators/selic-effective/observations?from=2024-01-30&to=2024-02-05"
```

A primeira consulta traz a última meta disponível. A segunda retorna as taxas efetivas publicadas no período, com datas inclusivas e valores em texto decimal (% ao ano). Para percorrer o histórico, use `limit` e passe `nextAfter` como `after` na página seguinte. Use `asOf` para consultar revisões disponíveis até a data ou o instante escolhido. [Guia de execução](docs/local-development.md#selic-import-and-http-queries)

### Consultar o dólar PTAX localmente

Após aplicar as migrations, execute `npm run import:ptax`. A primeira coleta começa em 1º de julho de 1994. As seguintes revisitam 30 dias corridos por padrão. Use `-- --end 2024-02-05` para definir a data final, `-- --overlap-days 60` para alterar a janela ou `-- --reconcile` para conferir todo o histórico.

```powershell
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl"
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl?date=2024-02-05"
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl?view=closing&from=2024-02-01&to=2024-02-29"
```

As consultas retornam o último boletim persistido, todos os boletins da data e os fechamentos no intervalo inclusivo. Compra e venda são valores decimais em texto, em reais por dólar. O horário mantém as frações de segundo da fonte. Dias sem cotação retornam uma lista vazia. A consulta de fechamentos aceita até 3.660 dias e retorna 100 registros por página por padrão. Use `limit` (1 a 366) e passe `nextAfter` como `after` na próxima página. Em qualquer consulta, `asOf` aceita um instante com fuso ou uma data inclusiva em UTC para recuperar as revisões coletadas até aquele momento.

### Importar preços individuais de combustíveis

Para carregar as estatísticas oficiais semanais e mensais, aplique as migrations e execute `npm run import:anp-statistics`. Para importar uma planilha oficial específica, use `npm run import:anp-statistics -- --file caminho/planilha.xlsx`. Consulte `/api/v1/fuels/statistics?frequency=monthly&level=state&from=2024-01-01&to=2024-12-31`. Os níveis são `country`, `region`, `state` e `municipality`. Use os nomes oficiais nos filtros `product`, `location` e `state`. As datas limitam o início do período. Passe `nextOffset` como `offset` para a próxima página. A API retorna os valores publicados pela ANP, incluindo médias ponderadas onde aplicável.

Consulte `GET /api/v1/fuels/prices` depois de importar os dados da ANP. Filtre por `cnpj` (14 dígitos), parte do nome (`name`), bandeira exata (`brand`), UF (`state`), município (`municipality`) ou produto (`product`). Use `from` e `to` inclusivos para intervalos de até 3.660 dias. Sem datas, a consulta cobre os últimos 30 dias. Use `sort=price` com um único produto para ordenar por menor preço. Cada página tem 50 registros por padrão e aceita `limit` de até 100. Passe `nextAfter` como `after` com as mesmas datas efetivas, filtros e ordenação.

Após aplicar as migrations no PostgreSQL, execute `npm run import:anp` para carregar os últimos cinco anos disponíveis da pesquisa de revenda da ANP. O importador lê os arquivos semestrais e as publicações mensais mais recentes. Os preços individuais e a origem dos arquivos ficam registrados no banco. [Guia de importação](docs/local-development.md#anp-individual-fuel-price-import)

## Dados previstos para o MVP

| Fonte | Dados |
| --- | --- |
| IBGE | Variação mensal do IPCA nacional. |
| Banco Central do Brasil | Meta da Selic, Selic efetiva anualizada e cotações PTAX de compra e venda do dólar em reais, com taxas de fechamento e boletins intradiários disponíveis. |
| ANP | Preços pesquisados no varejo de gasolina comum e aditivada, etanol, diesel S10 e S500, GNV e GLP. Estatísticas oficiais semanais e mensais nos níveis geográficos publicados pela ANP. |

Consulte a [documentação das fontes](docs/data-sources.pt-BR.md) para conferir a cobertura e os identificadores das séries.

## Acesso à API

Os erros usam um objeto JSON com `error.code` e `error.message`. Use o status HTTP e o código para tratar falhas. Filtros inválidos retornam `400 INVALID_QUERY`, rotas desconhecidas retornam `404 NOT_FOUND`, conexões indisponíveis com o banco retornam `503 DATABASE_UNAVAILABLE` e erros inesperados retornam `500 INTERNAL_ERROR`.

- **Dados atuais e históricos.** Consulte o último valor disponível por padrão ou selecione uma data ou um período de referência anterior. Quando disponível, `asOf` permite consultar os dados que a API já havia registrado até um instante escolhido, com base no momento em que cada coleta foi concluída com sucesso.
- **Origem e atualização.** Os resultados indicarão a fonte, a unidade, o período de referência e a última atualização bem-sucedida. As consultas usarão dados armazenados, que permanecem disponíveis durante falhas nas fontes.
- **JSON e documentação interativa.** Abra `http://127.0.0.1:3000/api/docs` para explorar o contrato OpenAPI 3.1 gerado e experimentar as operações públicas. Use **Authorize** para enviar uma chave opcional. As requisições interativas seguem as mesmas cotas dos outros clientes.
- **Acesso gratuito com chave opcional.** O acesso anônimo e o acesso com chave oferecem os mesmos dados públicos. A chave é somente para leitura, exige verificação por e-mail e permite mais requisições.

| Modalidade | Requisições por minuto | Requisições por dia |
| --- | ---: | ---: |
| Anônima, por IP | 30 | 1.000 |
| Com chave, por consumidor | 120 | 10.000 |

Os limites são valores iniciais e podem mudar. Ao atingir um deles, a API retornará HTTP `429` com o cabeçalho `Retry-After`. Veja o [escopo do MVP](docs/mvp.pt-BR.md) e a [decisão sobre acesso à API (em inglês)](docs/adr/0007-api-access-strategy.md).

## Executar localmente

Com Node.js 24 e npm instalados, execute na raiz do repositório:

```powershell
npm ci
npm run dev
```

Verifique se o servidor HTTP local responde. Se você alterou a porta padrão, use a porta exibida na inicialização.

```powershell
curl.exe -i http://127.0.0.1:3000/health
```

`GET /health` retorna HTTP `200` com o corpo `{"status":"ok"}` em `application/json`. A rota verifica o processo HTTP de forma independente do banco e das fontes de dados. Consulte o [guia de desenvolvimento local (em inglês)](docs/local-development.md) para configurar o ambiente e verificar o banco.

## Documentação e contribuições

| Tema | Português | Inglês |
| --- | --- | --- |
| Escopo do MVP | [Consultar](docs/mvp.pt-BR.md) | [Ler](docs/mvp.md) |
| Requisitos | [Consultar](docs/requirements.pt-BR.md) | [Ler](docs/requirements.md) |
| Fontes de dados | [Consultar](docs/data-sources.pt-BR.md) | [Ler](docs/data-sources.md) |
| Arquitetura | [Consultar](docs/architecture.pt-BR.md) | [Ler](docs/architecture.md) |
| Distribuição e execução local | [Consultar](docs/production.pt-BR.md) | [Ler](docs/production.md) |

Acompanhe as entregas nas [milestones do GitHub](https://github.com/pedrofabriciodev/brazil-economic-data-api/milestones). Use as [issues](https://github.com/pedrofabriciodev/brazil-economic-data-api/issues) para relatar problemas, tirar dúvidas sobre o projeto ou propor melhorias.

## Licença

O código-fonte do projeto está disponível sob a [licença MIT](LICENSE). Para informações sobre os conjuntos de dados, consulte a [documentação das fontes](docs/data-sources.pt-BR.md).

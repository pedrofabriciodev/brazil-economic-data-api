# Brazil Economic Data API — MVP

**Versão para consulta** · [Versão oficial em inglês](mvp.md)

**F0.3 · Escopo aprovado.** Este documento define a primeira versão pública. A lista de verificação acompanha as evidências de entrega. Novas propostas de funcionalidade vão para o backlog de versões posteriores.

## O que o consumidor poderá fazer

Explorar séries econômicas oficiais brasileiras, obter os últimos valores disponíveis e consultar períodos históricos. Cada resultado identifica a medida, a unidade, a fonte e as datas relevantes. O consumidor poderá verificar a atualização dos dados e reconstruir o que a API conhecia na data de corte escolhida.

Os [requisitos](requirements.pt-BR.md) definem comportamentos e cenários de aceite. O documento de [fontes de dados](data-sources.pt-BR.md) registra cobertura, estratégias de importação e verificações pendentes por instituição.

## Escopo da primeira versão

| Área | Entrega | Requisitos |
|---|---|---|
| IBGE | Variação percentual mensal do IPCA nacional | RF-11 |
| BCB · Selic | Meta do Copom e Selic efetiva anualizada com base em 252 dias úteis | RF-12 |
| BCB · USD/BRL | Compra e venda de fechamento desde a primeira data disponível a partir de 01/07/1994, boletins intradiários disponíveis e última cotação | RF-13, RF-34, RF-35 |
| ANP · Revendedores | Sete produtos, busca de revendas, histórico de preços, filtros geográficos e por bandeira, ordenação e datas da pesquisa | RF-14, RF-15, RF-36–RF-38, RF-40, RF-41 |
| ANP · Agregados | Todo o histórico oficial disponível de estatísticas semanais e mensais para Brasil, regiões, estados e municípios | RF-39 |
| Operação dos dados | Validação, normalização, importações idempotentes, revisões rastreáveis, agendamento, reconciliação e reprocessamento autorizado | RF-01–RF-10, RF-24, RF-25 |
| REST | Catálogo, filtros de período inclusivos, paginação, erros padronizados, verificação de saúde e documentação interativa | RF-16–RF-21 |
| Acesso | Consultas públicas gratuitas, chaves opcionais de leitura, verificação de e-mail, rotação, revogação e cotas | RF-22, RF-23, RF-31, RF-32 |

A carga inicial de revendas da ANP cobre os cinco anos anteriores. Preservar esse histórico à medida que novas pesquisas chegarem. Para todas as fontes, `asOf` usa o instante da coleta bem-sucedida. Um período antigo importado pela primeira vez hoje passa a ter cobertura de versões a partir de hoje.

## Acesso e formatos

Ambas as modalidades oferecem os mesmos dados públicos. As cotas iniciais do RF-23 são configuráveis conforme o RNF-15. Atingir qualquer limite faz a próxima requisição receber HTTP 429 com `Retry-After`.

| Modalidade | Por minuto | Por dia |
|---|---:|---:|
| Anônimo, por IP | 30 | 1.000 |
| Autenticado, por consumidor | 120 | 10.000 |

Verificar a titularidade do e-mail antes de emitir, rotacionar ou revogar uma chave. Os links de verificação expiram e funcionam uma vez. As respostas de dados e de erros usam apenas JSON. O Swagger UI em `/api/docs` recebe o contrato público OpenAPI 3.1 gerado em memória a partir dos schemas Zod e dos metadados das operações. O navegador permite inspecionar esse contrato mesmo sem endpoint separado para download.

## Critérios de conclusão

O MVP é distribuído pelo repositório para execução local. Uma instância hospedada é opcional e deve respeitar a política de custo zero. [Plano de distribuição](production.pt-BR.md)

Aplicar RNF-01–RNF-15 e RN-01–RN-21 durante o desenvolvimento. Antes da publicação, conferir cada item no serviço em execução e nos resultados dos testes.

- [ ] As três fontes alimentam o catálogo. Conferir unidades, precisão, cobertura e atribuição com amostras das fontes.
- [ ] Importações agendadas, reprocessamentos concorrentes e reconciliação preservam unicidade e versões. Os logs identificam lotes com falha e novas tentativas.
- [ ] Conferir filtros, ordenação, paginação, últimos valores e `asOf`. Durante uma indisponibilidade simulada da fonte, os dados persistidos e a última atualização bem-sucedida permanecem disponíveis.
- [ ] Testar acesso anônimo e autenticado, verificação de e-mail, rotação e revogação, ambas as janelas de cotas e bloqueio do acesso administrativo para consumidores. Conferir a proteção de segredos e verificar HTTPS em eventual instância hospedada.
- [ ] Executar cenários de aceite, testes unitários e de integração na CI. Conferir o comportamento da API com a OpenAPI e realizar uma consulta pelo Swagger UI local.
- [ ] Validar a configuração local em uma cópia limpa e executar as migrations versionadas em um PostgreSQL vazio. Atender às metas de latência acordadas no RNF-12 para uma carga documentada.
- [ ] Confirmar obrigações de reutilização, atualizar o README e a documentação bilíngue e validar o health check local e os exemplos executáveis.

## Versões posteriores

RF-26–RF-30 abrangem análises e listagem completa de revisões. RF-33 abrange o frontend web para consumidores. Outras séries, cotações contínuas de mercado e exportações CSV ou Excel ficam como possibilidades para o backlog.

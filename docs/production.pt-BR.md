# Distribuição e execução local

**Versão para consulta** · [Versão oficial em inglês](production.md)

O MVP será distribuído como um repositório público que pode ser executado localmente. O projeto tem **orçamento zero para hospedagem**. Uma instância online é opcional se houver como configurar e manter a API, o worker agendado e o PostgreSQL persistente de graça. O release pode ser concluído e demonstrado a partir de um clone limpo. [Decisão de arquitetura](adr/0008-production-hosting.md)

## Executar localmente

Use Node.js 24, npm e Docker Compose na sua máquina. O PostgreSQL roda no serviço local do Compose. Aplique as migrations e rode os importadores para popular o banco. Execute `npm run dev` e abra `/api/docs` no endereço e na porta configurados. Para atualizações automáticas, execute `npm run worker` em outro terminal. O worker usa o mesmo banco local e precisa de uma conexão direta para os bloqueios por sessão. As consultas anônimas e os testes automatizados funcionam sem conta no Resend. [Guia local](local-development.md)

## Instância online opcional

Um serviço gratuito teria de oferecer espaço persistente para o histórico, um worker ativo nos horários previstos e conexões diretas ou em modo de sessão para o PostgreSQL. Antes de habilitar um domínio público, confira limites, HTTPS, backups, recuperação, permissões de reutilização dos dados e regras de cobrança. O GitHub Pages hospeda páginas estáticas. O PostgreSQL gratuito do Render expira em 30 dias. A Oracle pode recolher instâncias Always Free ociosas. Essas alternativas ainda não confirmam uma instância hospedada sustentável para este release. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [Render](https://render.com/docs/free) · [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## Medição local

Execute `node --import tsx tests/benchmarks/local-sizing.ts` com o PostgreSQL de testes do Compose disponível. O comando cria um banco temporário vazio, aplica as migrations e descarta o banco ao terminar. Cada arquivo sintético representa 500 revendedores, 28 dias e sete produtos. O teste carrega 98.000 registros e compara a latência de consultas antes e durante a importação de mais 98.000. Oito clientes concorrentes pedem páginas de 50 itens, metade por CNPJ e metade por produto e UF, ordenados por preço.

| Consulta no PostgreSQL 17 local | Requisições | p50 HTTP | p95 HTTP |
| --- | ---: | ---: | ---: |
| Histórico por revendedor antes da importação | 40 | 39 ms | 72 ms |
| Preço por produto e UF antes da importação | 40 | 56 ms | 116 ms |
| Histórico por revendedor durante a importação | 719 | 45 ms | 126 ms |
| Preço por produto e UF durante a importação | 359 | 105 ms | 197 ms |

A fase concorrente levou 10,5 segundos. A tabela de preços individuais e seus índices ocuparam 37,7 MiB para 98.000 linhas e 79,4 MiB para 196.000 linhas. Extrapolando as 90.998 ocorrências oficiais de novembro para 60 meses, a estimativa é de 5,46 milhões de observações e 2,2 GiB à densidade medida. Reserve espaço adicional no disco local para revisões, planilhas de agregados, WAL do PostgreSQL e staging temporário. A carga integral de agregados ainda depende dos arquivos municipais antigos cujos downloads foram interrompidos. [Dados da ANP e cobertura](data-sources.pt-BR.md)

Na medição local, a API e o importador compartilharam um processo Node e usaram cotas específicas de teste. Os números descrevem essa carga sintética e essa máquina. O volume histórico completo e o consumo de memória das planilhas antigas ainda precisam de uma medição específica.

## Validação local na F7.2

Parta de um clone limpo, instale as dependências pelo lockfile, inicie o PostgreSQL e aplique todas as migrations. Verifique o health check, o Swagger UI, uma consulta com dados, o agendamento e o reprocessamento manual. Execute a CI, documente como reproduzir a demonstração e teste a restauração local quando for necessário conservar os dados. As verificações de HTTPS e disponibilidade externa ficam para uma eventual instância hospedada. [Checklist do MVP](mvp.pt-BR.md)

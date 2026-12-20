# Brazil Economic Data API — Arquitetura de software

**Versão para consulta** · [Versão oficial em inglês](architecture.md)

**F0.4 · Projeto arquitetural aprovado em 18/12/2026.** A estrutura de diretórios, os processos e os exemplos descrevem a implementação planejada. Consulte a [lista de entrega do MVP](mvp.pt-BR.md), os [requisitos e critérios de aceite](requirements.pt-BR.md) e as [evidências sobre as fontes](data-sources.pt-BR.md).

## 1. Visão geral

O consumidor poderá consultar dados já publicados durante uma indisponibilidade da fonte. O processo HTTP lê o PostgreSQL. Um processo independente, o worker, coleta, valida e publica os dados oficiais. Cada resultado identifica origem, referência e atualização. Ambos compartilham um projeto TypeScript e um banco.

```mermaid
flowchart LR
    Client[Consumidor] --> API
    UI[Swagger UI] --> API
    subgraph Docker
        API[API Express] -->|Consultar séries| DB[(PostgreSQL)]
        API -->|Gerir acesso| DB
        Worker[Worker] -->|Publicar lotes| DB
    end
    API -->|Verificação| Email[Resend]
    IBGE[IBGE] --> Worker
    BCB[BCB SGS / PTAX] --> Worker
    ANP[ANP] --> Worker
```

O diagrama mostra os serviços locais e o fluxo de dados. O MVP é distribuído pelo GitHub para execução local, com PostgreSQL no Docker Compose e processos separados de API e worker. Consulte a [distribuição e execução local](production.pt-BR.md) para ver a política de custo zero e as verificações do release.

## 2. Princípios arquiteturais

- Entregar em cada incremento o percurso da importação à consulta documentada. Começar pelo IPCA, depois Selic, PTAX e combustíveis. Testar e documentar cada incremento.
- Manter as regras econômicas independentes de formatos externos e frameworks. Validar entradas nas fronteiras e preservar precisão e origem.
- Publicar apenas lotes validados. Permitir novas tentativas seguras e manter disponíveis os últimos dados válidos. Introduzir abstrações quando houver uma dependência concreta ou comportamento repetido que as justifique.

## 3. Monólito modular

| Alternativa | Benefício | Custo para o projeto |
|---|---|---|
| Monólito tradicional por camadas | Configuração simples | Uma mudança de negócio atravessa vários diretórios globais |
| **Monólito modular** | Módulos coesos, chamadas locais e transações compartilhadas | A equipe precisa preservar as fronteiras em uma base comum |
| Microsserviços | Implantação e escala independentes | Contratos de rede, falhas distribuídas e mais infraestrutura |

Um repositório e uma versão de software abrangem os dois pontos de entrada. Os módulos se comunicam por contratos de aplicação. A montagem das dependências conecta os módulos dentro de cada processo. Consulte o [ADR 0001](adr/0001-modular-monolith.md).

## 4. Camadas e responsabilidades

As setas indicam dependências de código. Infrastructure implementa os contratos definidos em Application. Domain concentra as regras de negócio.

```mermaid
flowchart BT
    P[Presentation] --> A[Application]
    I[Infrastructure] --> A
    A --> D[Domain]
    I --> D
```

| Camada | Responsabilidade | Exemplo |
|---|---|---|
| Domain | Entidades, invariantes e erros de domínio | Determinar se o valor altera a versão vigente |
| Application | Casos de uso, contratos e limites transacionais | Coordenar a importação do IPCA ou selecionar observações na data de corte |
| Infrastructure | Formatos externos, SQL, arquivos e provedores | Validar resposta do IBGE, consultar via Drizzle ou enviar e-mail pelo Resend |
| Presentation | Validação HTTP, autenticação, cotas, erros e documentação | Converter parâmetros em entrada do caso de uso e retornar JSON |

A sequência abaixo mostra uma consulta histórica após os controles de acesso. Application chama um contrato. Em execução, o repositório injetado executa o SQL.

```mermaid
sequenceDiagram
    actor User as Consumidor
    participant HTTP as Presentation
    participant App as Application
    participant Rules as Domain
    participant Repo as Infrastructure
    participant DB as PostgreSQL
    User->>HTTP: Consulta de histórico
    HTTP->>App: Filtros validados e asOf
    App->>Rules: Validar período e frequência
    Rules-->>App: Intervalo válido
    App->>Repo: Consultar versões publicadas via contrato
    Repo->>DB: SELECT
    DB-->>Repo: Registros
    Repo-->>App: Observações
    App-->>HTTP: Resultado e metadados
    HTTP-->>User: HTTP 200 JSON
```

## 5. Fronteiras dos módulos

| Módulo | Responsabilidades | Dependências externas |
|---|---|---|
| `indicators` | Catálogo, IPCA, Selic, histórico e revisões | Agregados do IBGE, SGS do BCB |
| `exchange-rates` | Pares de moedas, compra e venda, boletins intradiários e fechamento | PTAX do BCB |
| `fuels` | Produtos, revendas, localidades, preços pesquisados e agregados oficiais | CSV, ZIP e XLSX da ANP |
| `access` | Titularidade do e-mail, ciclo de vida das chaves, autenticação e cotas | Resend |
| `imports` | Agendamento, execuções, bloqueios, novas tentativas e progresso da sincronização | node-cron, PostgreSQL |

Por exemplo, `imports` inicia uma tarefa de combustíveis e registra seu resultado. O módulo `fuels` interpreta os campos da ANP e define identidade e persistência dos preços. Outros módulos acessam essas operações pelos casos de uso públicos de `fuels`. O acesso ao banco compartilhado deve respeitar essas responsabilidades.

## 6. Organização de diretórios

Agrupar por módulo de negócio e depois por camada. Criar diretórios conforme surgirem responsabilidades. O exemplo detalha um módulo.

```text
.github/workflows/
docs/adr/
drizzle/
src/
  config/
    env.ts
    logger.ts
  modules/
    indicators/
      domain/
        entities/
        errors/
      application/
        ports/
          observation-repository.ts
          ipca-provider.ts
        use-cases/
          import-ipca.ts
          import-ipca.spec.ts
          get-indicator-history.ts
      infrastructure/
        adapters/
        repositories/
        schemas/
      presentation/
        controllers/
        routes/
        schemas/
    exchange-rates/
    fuels/
    access/
    imports/
  shared/
    database/
    errors/
    http/
    openapi/
  app.ts
  server.ts
  worker.ts
tests/
  integration/
  fixtures/
.env.example
compose.yaml
Dockerfile
drizzle.config.ts
eslint.config.js
package.json
package-lock.json
tsconfig.json
vitest.config.ts
```

Manter schemas das fontes em Infrastructure e schemas HTTP em Presentation. Reservar `shared` para necessidades comuns comprovadas, como o pool de conexões e a tradução de erros. Usar `config` para validar o ambiente e configurar logs.

| Convenção | Aplicação | Exemplos |
|---|---|---|
| kebab-case | Arquivos e diretórios | `get-indicator-history.ts`, `exchange-rates` |
| PascalCase | Classes, interfaces, tipos | `IbgeAdapter`, `ObservationRepository` |
| camelCase | Funções, variáveis e schemas Zod | `referencePeriod`, `indicatorSchema` |
| UPPER_SNAKE_CASE | Constantes globais e variáveis de ambiente | `MAX_PAGE_SIZE`, `DATABASE_URL` |
| snake_case | Tabelas e colunas PostgreSQL | `economic_indicators`, `reference_period` |

Usar inglês no código, nomes de arquivos, commits e documentação oficial. Manter a versão de consulta em português alinhada.

## 7. Gestão de dependências

Cada processo monta suas dependências ao iniciar. `app.ts` configura o Express para permitir testes HTTP. `server.ts` conecta as dependências e inicia o servidor. `worker.ts` monta os casos de uso de importação e inicia o agendador. Injetar dependências manualmente por construtores ou argumentos de funções.

```mermaid
flowchart TD
    Factory[Composition root] --> UseCase[ImportIpca]
    UseCase --> Port[IpcaProvider]
    UseCase --> Repository[ObservationRepository]
    Adapter[IbgeAdapter] -.-> Port
    Drizzle[DrizzleObservationRepository] -.-> Repository
    Fake[InMemoryObservationRepository] -.-> Repository
    Adapter --> IBGE[IBGE API]
    Drizzle --> DB[(PostgreSQL)]
```

As setas pontilhadas indicam implementações dos contratos de aplicação. Um teste pode injetar um repositório em memória e um provedor controlado para exercitar o mesmo caso de uso.

## 8. Padrões de projeto

| Decisão | Aplicação |
|---|---|
| Repository | Definir consultas e operações em lote específicas. Manter Drizzle em Infrastructure. |
| Adapter | Isolar IBGE, SGS, PTAX, ANP e Resend. SGS e PTAX usam formatos de erro e data distintos. |
| Mapper | Usar funções tipadas para conversões entre fonte, domínio, banco e HTTP. |
| Factory e injeção manual | Extrair uma função de fábrica quando a montagem se repetir ou ficar complexa. |
| Strategy | Reavaliar quando mais de uma integração apresentar algoritmos intercambiáveis. |

Adiar repositórios CRUD genéricos, contêineres de injeção, Abstract Factory, Mediator, CQRS, event sourcing e Unit of Work próprio. Começar com casos de uso explícitos e transações do Drizzle.

## 9. Importação de dados

| Fonte | Carga inicial | Execuções seguintes |
|---|---|---|
| IBGE · 1737/63 | Histórico mensal numérico disponível do IPCA em lotes | Buscar meses ausentes e rever mudanças em `modificacao`. Comparar os valores efetivos. |
| SGS · 432 e 1178 | Histórico diário disponível em janelas de até dez anos | Rever uma janela configurável por série, respeitando calendários distintos. |
| PTAX · USD/BRL | Fechamentos disponíveis desde julho de 1994 e boletins intradiários disponíveis | Rever janela móvel. Preservar tipo e frações de segundo. Contar uma vez o fechamento presente em dois endpoints. |
| ANP · Revendedores | Cinco anos anteriores de pesquisas disponíveis, preservados depois | Detectar arquivos novos e alterados. Verificar sobreposição mensal e semestral. |
| ANP · Agregados | Todo o histórico semanal e mensal disponível | Importar estatísticas oficiais de cada nível geográfico, preservando a ponderação. |

```mermaid
flowchart TD
    Start[Agendamento ou nova tentativa autorizada] --> Lock{Obteve o lock?}
    Lock -->|Não| Skip[Registrar tentativa ignorada]
    Lock -->|Sim| Scope[Selecionar períodos ou arquivos]
    Scope --> Read[Coletar, validar e normalizar]
    Read --> Compare{Comparar com valor vigente}
    Compare -->|Novo| Insert[Primeira versão]
    Compare -->|Alterado| Revise[Adicionar revisão]
    Compare -->|Igual| Keep[Preservar versão]
    Insert --> Commit[Confirmar publicação e progresso]
    Keep --> Commit
    Revise --> Commit
    Commit --> Release[Liberar lock]
```

O diagrama mostra o caminho de sucesso. Uma falha preserva o último ponto de sincronização confirmado. A reconciliação periódica compara o histórico anterior com a fonte, inclusive fora da janela habitual. Consulte o [ADR 0003](adr/0003-data-synchronization.md).

### Identidade e tempo da observação

| Campo ou conceito | Significado |
|---|---|
| `referencePeriod` | Mês, dia ou intervalo pesquisado. A PTAX também exige tipo de boletim e horário preciso. |
| `publishedAt` | Instante de publicação oficial quando informado |
| `sourceModifiedAt` | Sinal de modificação na precisão fornecida pela fonte |
| `collectedAt` | Instante da coleta bem-sucedida da versão publicada, usado em `asOf` |

Selecionar a versão visível mais recente de cada observação até o corte. Sem corte, usar a versão vigente. Uma primeira carga hoje de períodos antigos inicia hoje a cobertura de versões. Repetir dados idênticos preserva o instante da versão original. O corte em UTC para datas sem horário ainda exige confirmação. Consulte o [ADR 0004](adr/0004-temporal-versioning.md).

## 10. Worker de importação

| Modelo de execução | Compromisso |
|---|---|
| Processo único | Implantação simples, com risco de atrasar requisições ao processar arquivos. |
| **API e worker separados** | Event loops e reinicializações independentes. Dimensionar CPU, memória, E/S e conexões compartilhadas. |
| Fila distribuída | Reavaliar Redis e BullMQ se o acúmulo medido de tarefas ou o paralelismo exigir distribuição. |

Usar comandos de inicialização distintos para os dois containers. Uma imagem Docker comum é uma opção. Usar PostgreSQL isolado nos testes de integração e na CI. Ao iniciar, o worker verifica o último escopo concluído, execuções interrompidas e períodos ausentes. Agendamento e recuperação seguem as mesmas regras de bloqueio e repetição.

| Verificação proposta | Valor inicial para avaliação |
|---|---|
| IPCA e Selic | Verificação diária conforme os calendários de divulgação |
| PTAX | A cada 15 minutos durante a divulgação e verificação diária do fechamento |
| ANP | Verificar arquivos diariamente às 03h de Brasília e avaliar reconciliação mensal |

As verificações detectam publicações disponíveis. Os metadados de atualização devem refletir importações bem-sucedidas e a data original da observação. Confirmar limites e janelas das fontes antes de ativar agendamentos.

## 11. Concorrência e consistência

Usar uma chave estável para tarefas concorrentes sobre o mesmo recurso. Por exemplo, o reprocessamento manual e a importação agendada do mesmo conjunto da ANP devem disputar o mesmo lock. O número 1001 é ilustrativo.

```mermaid
sequenceDiagram
    participant A as Worker A
    participant DB as PostgreSQL
    participant B as Worker B
    A->>DB: pg_try_advisory_lock(1001)
    DB-->>A: true
    B->>DB: pg_try_advisory_lock(1001)
    DB-->>B: false
    B->>DB: SKIPPED
    A->>DB: Validar e publicar
    A->>DB: pg_advisory_unlock(1001)
    DB-->>A: true
```

Reservar um cliente `pg` para o lock de sessão. Liberar o lock em caso de sucesso ou falha antes de devolver a conexão. Descartá-la se houver dúvida sobre a liberação. Interromper a publicação caso a sessão seja perdida. Usar conexão direta ou pool em modo de sessão nesse fluxo. Garantir também unicidade e idempotência. Consulte o [ADR 0005](adr/0005-worker-execution.md).

### Grandes importações da ANP

```mermaid
flowchart LR
    File[CSV / ZIP / XLSX] --> Stream[Decodificar e validar]
    Stream --> Batch[Lotes limitados]
    Batch --> Stage[(Staging)]
    Stage --> Check{Completo e válido?}
    Check -->|Sim| Tx[Publicação transacional]
    Check -->|Não| Fail[Registrar falha]
    Tx --> Live[(Dados publicados)]
    Live --> API[HTTP API]
```

Ler registros progressivamente e desacelerar a leitura quando a gravação ficar atrasada. Começar os testes com 1.000 registros por lote. Para 100.000 linhas, isso representa cerca de 100 inserções em lote. Isolar o staging por tentativa e validar toda a unidade de publicação antes de promovê-la. Lotes pequenos do IBGE e BCB podem usar transações convencionais. Avaliar COPY do PostgreSQL após medir a vazão.

## 12. Erros e recuperação

```mermaid
stateDiagram-v2
    [*] --> PENDING
    PENDING --> SKIPPED
    PENDING --> RUNNING
    RUNNING --> COMPLETED
    RUNNING --> FAILED
    COMPLETED --> [*]
    FAILED --> [*]
    SKIPPED --> [*]
```

Uma nova tentativa referencia a anterior. Reconciliar execuções interrompidas em RUNNING após verificar se ainda estão ativas. Registrar fonte, escopo, duração, contagens, resultado e identificador de correlação. Preservar o instante do último sucesso após uma falha.

| Condição | Tratamento |
|---|---|
| Timeout, interrupção de rede, 5xx transitório | Esperas exponenciais limitadas com variação aleatória. Avaliar intervalos de 5, 15 e 45 segundos. |
| 429 da fonte | Respeitar `Retry-After` quando presente e limitar tentativas. |
| SGS 400 ou 406 por intervalo excessivo | Corrigir parâmetros ou subdividir o período antes de repetir. |
| SGS 404 por ausência de valores ou PTAX vazia | Conferir mensagem e calendário. Preservar lacunas esperadas e investigar as inesperadas. |
| Schema inválido, arquivo corrompido ou linha conflitante | Identificar rejeições, impedir publicação incompleta e preservar dados anteriores. |

Traduzir erros da aplicação de forma centralizada para JSON com status, código estável e orientação. Rejeitar períodos inválidos com 400. Retornar coleção vazia para consulta válida sem resultados e informar o início da cobertura de versões para cortes anteriores.

## 13. Segurança e acesso

Consultas públicas de dados são gratuitas. As duas modalidades expõem os mesmos dados. RF-23 e RNF-15 definem limites iniciais configuráveis.

| Modalidade | Por minuto | Por dia |
|---|---:|---:|
| Anônima, por IP | 30 | 1.000 |
| Autenticada, por consumidor | 120 | 10.000 |

```mermaid
flowchart TD
    Request[Consulta pública] --> Key{Chave enviada?}
    Key -->|Não| IP[Cota por IP]
    Key -->|Sim| Valid{Chave de leitura válida?}
    Valid -->|Não| Denied[401]
    Valid -->|Sim| Consumer[Cota por consumidor]
    IP --> Limit{Ambas as cotas permitem acesso?}
    Consumer --> Limit
    Limit -->|Não| Retry[429 + Retry-After]
    Limit -->|Sim| Query[Executar consulta]
```

```mermaid
sequenceDiagram
    actor User as Consumidor
    participant API as Access
    participant DB as PostgreSQL
    participant Mail as Resend
    User->>API: Solicitar acesso por e-mail
    API->>DB: Salvar verificador com expiração
    API->>Mail: Enviar link de verificação
    API-->>User: Confirmação genérica
    Mail-->>User: E-mail de verificação
    User->>API: Confirmar titularidade
    API->>DB: Consumir token e gravar verificador da chave atomicamente
    DB-->>API: Transação confirmada
    API-->>User: Exibir chave uma vez
```

Exigir HTTPS em produção e receber chaves de leitura em cabeçalhos. Verificar titularidade do e-mail para emissão, rotação e revogação. Restringir reprocessamentos a operadores autorizados. Limitar tentativas inválidas e pedidos repetidos de e-mail. Excluir credenciais, links de verificação e e-mails pessoais dos logs e erros. Validade dos tokens, renovação das cotas e persistência dos contadores após reinícios permanecem em aberto. Consulte o [ADR 0007](adr/0007-api-access-strategy.md).

## 14. Documentação da API

```mermaid
flowchart LR
    Zod[Schemas Zod] --> Validation[Validação HTTP]
    Zod --> Types[Tipos TypeScript]
    Zod --> Registry[Registro OpenAPI]
    Meta[Operações públicas e exemplos] --> Registry
    Registry --> Spec[OpenAPI 3.1]
    Spec --> UI[Swagger UI]
    Spec --> Tests[Testes de contrato]
    UI --> HTTP[Express]
```

Gerar o contrato em memória. Servir o Swagger UI em `/api/docs` com operações públicas e credenciais fictícias. O navegador pode inspecionar a especificação. Omitir rota dedicada de download. As chamadas interativas passam pelos mesmos controles dos demais clientes. Dados e erros usam JSON. Consulte o [ADR 0006](adr/0006-openapi-generation.md).

## 15. Stack tecnológica

Instalar incrementalmente com npm, separar dependências de execução e desenvolvimento e versionar `package-lock.json`. Verificar versões exatas, manutenção e compatibilidade ao introduzir cada recurso.

| Área | Seleção |
|---|---|
| Execução e compilação | Node.js 24 LTS, TypeScript strict, ES Modules, NodeNext, tsx no desenvolvimento, tsc na compilação, @types/node |
| HTTP | Express 5, @types/express, helmet, cors, express-rate-limit, Fetch nativo |
| Persistência | PostgreSQL, pg, @types/pg, drizzle-orm, drizzle-kit, migrations versionadas |
| Contratos | Zod 4, @asteasolutions/zod-to-openapi (linha compatível), swagger-ui-express, @types/swagger-ui-express |
| Arquivos | node:stream, csv-parse, ExcelJS, unzipper. Validar leitura progressiva com arquivos reais. |
| Precisão | NUMERIC do PostgreSQL. Preservar decimais antes de converter para números JavaScript. Avaliar decimal.js para cálculos. |
| Tarefas e acesso | node-cron, advisory locks do PostgreSQL, node:crypto, SDK do Resend |
| Logs | pino, pino-http, pino-pretty no desenvolvimento local |
| Testes | Vitest, Supertest, @types/supertest, @vitest/coverage-v8 |
| Qualidade | ESLint, typescript-eslint, Prettier, eslint-config-prettier |
| Entrega | Docker, Docker Compose, Git, GitHub Issues, Actions e Releases |

## 16. Estratégia de testes

| Nível | Local e evidências |
|---|---|
| Unitário | `*.spec.ts` junto à implementação. Conferir normalização, decimais, identidade das revisões, valores ausentes e lacunas de calendário. |
| Integração | `tests/integration/` com Supertest e PostgreSQL isolado. Exercitar migrations, sessões concorrentes, reversão de lotes, reprocessamento, cotas e uso simultâneo de tokens. |
| Contrato | Amostras controladas em `tests/fixtures/`. Validar respostas HTTP reais contra o contrato gerado. Simular falhas das fontes. |
| Entrega | Executar CI a partir de uma cópia limpa, conferir os critérios do MVP e medir latência HTTP durante uma importação representativa da ANP. Adicionar `tests/e2e/` quando necessário. |

## 17. Estratégia de versionamento

Usar commits semânticos pequenos e tags anotadas do Git. Alinhar a versão do pacote e `info.version` da OpenAPI com a versão do software, por exemplo `0.1.0` e tag `v0.1.0`. Manter a versão do formato OpenAPI (3.1) e a versão das rotas HTTP (por exemplo `/api/v1`) independentes da versão do software.

| Tag planejada | Marco |
|---|---|
| `v0.1.0` | Fundação, banco e health check validados |
| `v0.2.0` | IPCA de ponta a ponta |
| `v0.3.0` | Duas séries da Selic |
| `v0.4.0` | USD/BRL de fechamento e intradiário |
| `v0.5.0` | Revendedores e preços individuais |
| `v0.6.0` | Agregados oficiais de combustíveis |
| `v0.7.0` | Controles de acesso e segurança |
| `v0.8.0` | Coleta agendada e recuperação |
| `v0.9.0` | Estabilização, desempenho e documentação |
| `v1.0.0-rc.1` | Candidata à versão estável |
| `v1.0.0` | MVP publicado e contrato público estável |

Durante 0.x, os contratos podem evoluir. A partir de 1.0.0, usar patch para correções compatíveis, minor para funcionalidades compatíveis e major para mudanças públicas incompatíveis. Publicar as primeiras releases manualmente no GitHub com notas em inglês após validar cada marco. A release pode ser publicada depois da tag. Avaliar automação com GitHub Actions ao configurar a CI. [Versionamento semântico](https://semver.org/lang/pt-BR/) · [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

## 18. Registros de decisões arquiteturais

Os sete ADRs aprovados são mantidos em inglês. Cada um registra contexto, alternativas, decisão e consequências. Mudanças futuras devem referenciar a decisão substituída.

| ADR | Resumo da decisão |
|---|---|
| [0001](adr/0001-modular-monolith.md) | Manter um projeto modular com dois processos e PostgreSQL compartilhado. |
| [0002](adr/0002-architectural-layers.md) | Organizar por módulo de negócio e aplicar quatro camadas com injeção manual. |
| [0003](adr/0003-data-synchronization.md) | Usar coleta incremental por fonte e reconciliação. |
| [0004](adr/0004-temporal-versioning.md) | Preservar revisões e reconstruir dados pelo instante de coleta bem-sucedida. |
| [0005](adr/0005-worker-execution.md) | Executar worker com locks de sessão, lotes limitados e staging. |
| [0006](adr/0006-openapi-generation.md) | Gerar OpenAPI com Zod e expor operações públicas pelo Swagger UI. |
| [0007](adr/0007-api-access-strategy.md) | Oferecer acesso anônimo e chaves opcionais com verificação de e-mail via Resend. |

# Brazil Economic Data API — Software architecture

**Official English version** · [Português para consulta](architecture.pt-BR.md)

**F0.4 · Design approved on 2026-12-18.** This is the target architecture. The directory tree, processes and examples describe planned implementation. Use the [MVP checklist](mvp.md) to verify delivery, the [requirements](requirements.md) for acceptance criteria and [data sources](data-sources.md) for verified provider behavior.

## 1. Architectural overview

A consumer can query previously published data during an upstream outage. The HTTP process reads PostgreSQL. A separate worker collects, validates and publishes official data. Each result identifies its source, reference period and freshness. The two processes share a TypeScript project and a database.

```mermaid
flowchart LR
    Client[Consumer] --> API
    UI[Swagger UI] --> API
    subgraph Docker
        API[Express API] -->|Read series| DB[(PostgreSQL)]
        API -->|Manage access| DB
        Worker[Worker] -->|Publish batches| DB
    end
    API -->|Verification| Email[Resend]
    IBGE[IBGE] --> Worker
    BCB[BCB SGS / PTAX] --> Worker
    ANP[ANP] --> Worker
```

The diagram shows local services and data flow. The MVP is distributed on GitHub for local execution, with PostgreSQL in Docker Compose and separate API and worker processes. See [Distribution and local operation](production.md) for the zero-cost policy and release verification.

## 2. Architectural principles

- Deliver a complete path from ingestion to documented query for each increment. Start with IPCA, then Selic, PTAX and fuels. Test and document each increment.
- Keep economic rules independent of external formats and frameworks. Verify inputs at boundaries and retain source precision and provenance.
- Publish only validated batches. Make retries safe and keep the last successful data available. Introduce abstractions when a concrete dependency or repeated behavior justifies them.

## 3. Modular monolith

| Alternative | Benefit | Cost for this project |
|---|---|---|
| Traditional layered monolith | Simple setup | One business change spans several global directories |
| **Modular monolith** | Cohesive modules, local calls and shared transactions | Developers must enforce boundaries in a shared codebase |
| Microservices | Independent deployment and scaling | Network contracts, distributed failures and more infrastructure |

One repository and one release contain both entry points. Modules communicate through application contracts. The composition roots connect them in process. See [ADR 0001](adr/0001-modular-monolith.md).

## 4. Architectural layers

Arrows show source code dependencies. Infrastructure implements ports defined by Application. Domain owns the business rules.

```mermaid
flowchart BT
    P[Presentation] --> A[Application]
    I[Infrastructure] --> A
    A --> D[Domain]
    I --> D
```

| Layer | Responsibility | Example |
|---|---|---|
| Domain | Entities, invariants and domain errors | Decide whether a value changes the current version |
| Application | Use cases, ports and transaction boundaries | Coordinate an IPCA import or select observations at a cutoff |
| Infrastructure | External formats, SQL, files and providers | Validate an IBGE response, run a Drizzle query or send email via Resend |
| Presentation | HTTP validation, authentication, quotas, errors and documentation | Convert query parameters into use case input and return JSON |

The runtime sequence below shows a history request after access checks. Application calls a port. At runtime the injected repository executes SQL.

```mermaid
sequenceDiagram
    actor User as Consumer
    participant HTTP as Presentation
    participant App as Application
    participant Rules as Domain
    participant Repo as Infrastructure
    participant DB as PostgreSQL
    User->>HTTP: History request
    HTTP->>App: Validated filters and asOf
    App->>Rules: Check period and series frequency
    Rules-->>App: Valid interval
    App->>Repo: Find published versions via port
    Repo->>DB: SELECT
    DB-->>Repo: Rows
    Repo-->>App: Observations
    App-->>HTTP: Result and metadata
    HTTP-->>User: HTTP 200 JSON
```

## 5. Module boundaries

| Module | Owns | External dependencies |
|---|---|---|
| `indicators` | Catalog, IPCA, Selic, history and revisions | IBGE Aggregates, BCB SGS |
| `exchange-rates` | Currency pairs, buy/sell rates, intraday bulletins and closing quotes | BCB PTAX |
| `fuels` | Products, retailers, locations, surveyed prices and official aggregates | ANP CSV, ZIP and XLSX |
| `access` | Email ownership, key lifecycle, authentication and quota policies | Resend |
| `imports` | Scheduling, execution records, locks, retries and synchronization progress | node-cron, PostgreSQL |

For example, `imports` starts a fuel job and records its outcome. The `fuels` module interprets ANP fields and owns price identity and persistence. Other modules access those capabilities through the public use cases of `fuels`. Shared database access must respect these ownership boundaries.

## 6. Directory structure

Group files by business module, then by layer. Create directories as responsibilities appear. The example expands one module.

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

Keep provider-specific schemas in Infrastructure and HTTP schemas in Presentation. Reserve `shared` for proven cross-module needs such as the connection pool or common error translation. Use `config` for environment validation and logger configuration.

| Convention | Applies to | Examples |
|---|---|---|
| kebab-case | Files and directories | `get-indicator-history.ts`, `exchange-rates` |
| PascalCase | Classes, interfaces, types | `IbgeAdapter`, `ObservationRepository` |
| camelCase | Functions, variables and Zod schemas | `referencePeriod`, `indicatorSchema` |
| UPPER_SNAKE_CASE | Global constants and environment variables | `MAX_PAGE_SIZE`, `DATABASE_URL` |
| snake_case | PostgreSQL tables and columns | `economic_indicators`, `reference_period` |

Use English in code, filenames, commits and official documentation. Keep the Portuguese reference aligned.

## 7. Dependency management

Each process assembles its dependencies at startup. `app.ts` builds the Express app for HTTP tests. `server.ts` wires dependencies and starts listening. `worker.ts` wires import use cases and starts the scheduler. Inject dependencies manually through constructors or function arguments.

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

Dotted arrows indicate implementations of application ports. A test can inject an in-memory repository and a controlled provider to exercise the same use case.

## 8. Design patterns

| Decision | Use |
|---|---|
| Repository | Define focused queries and bulk operations per use case. Keep Drizzle in Infrastructure. |
| Adapter | Isolate IBGE, SGS, PTAX, ANP and Resend. SGS and PTAX have different error and date formats. |
| Mapper | Use typed functions for source, domain, storage and HTTP conversions. |
| Factory and manual injection | Extract a factory when assembly recurs or becomes complex. |
| Strategy | Revisit once multiple integrations expose interchangeable algorithms. |

Defer generic CRUD repositories, DI containers, Abstract Factory, Mediator, CQRS, event sourcing and a custom Unit of Work. Start with explicit use cases and Drizzle transactions.

## 9. Data ingestion

| Source | Initial load | Later runs |
|---|---|---|
| IBGE · 1737/63 | Available numeric monthly IPCA history in batches | Fetch missing months and recheck changes to `modificacao`. Compare actual values. |
| SGS · 432 and 1178 | Available daily history in windows up to ten years | Recheck a configurable overlap per series, respecting different calendars. |
| PTAX · USD/BRL | Available closes from July 1994 and available intraday bulletins | Recheck a rolling window. Preserve bulletin type and fractional seconds. Count the close once across endpoints. |
| ANP · Retailers | Five preceding years of available surveys, retained thereafter | Detect new and revised files. Check overlaps between monthly and semester files. |
| ANP · Aggregates | Complete available weekly and monthly history | Import official aggregates at each geographic level, preserving the weighting method. |

```mermaid
flowchart TD
    Start[Scheduled or authorized retry] --> Lock{Lock acquired?}
    Lock -->|No| Skip[Record skipped attempt]
    Lock -->|Yes| Scope[Select periods or files]
    Scope --> Read[Fetch, validate and normalize]
    Read --> Compare{Compare with current value}
    Compare -->|New| Insert[First version]
    Compare -->|Changed| Revise[Append revision]
    Compare -->|Same| Keep[Keep current version]
    Insert --> Commit[Commit publication and progress]
    Keep --> Commit
    Revise --> Commit
    Commit --> Release[Release lock]
```

The diagram shows the successful path. A failed batch retains its previous checkpoint. Periodic reconciliation compares older history with the source, including records outside the normal recheck window. See [ADR 0003](adr/0003-data-synchronization.md).

### Observation identity and time

| Field or concept | Meaning |
|---|---|
| `referencePeriod` | Economic month, day or survey interval. PTAX also needs bulletin type and precise quotation time. |
| `publishedAt` | Official publication time when supplied |
| `sourceModifiedAt` | Modification signal at the precision provided by the source |
| `collectedAt` | Successful collection time of a published version, used for `asOf` |

Select the latest visible version of each observation at the requested cutoff. Without a cutoff, select the current version. Importing past observations today starts their revision coverage today. Replaying identical data preserves the original version timestamp. The proposed date-only UTC cutoff still needs confirmation. See [ADR 0004](adr/0004-temporal-versioning.md).

## 10. Background worker

| Execution model | Trade-off |
|---|---|
| Single process | Simple deployment, but CPU-intensive parsing can delay HTTP requests. |
| **Separate API and worker** | Independent event loops and restarts. Budget shared CPU, memory, I/O and database connections. |
| Distributed queue | Consider Redis and BullMQ if measured backlog or parallelism requires distributed scheduling. |

Use separate startup commands for the two containers. A shared Docker image is an option. Use an isolated PostgreSQL database for integration tests and CI. At startup the worker checks the last successful scope, interrupted runs and missing periods. Scheduled and recovery runs use the same lock and retry rules.

| Proposed polling plan | Initial setting for evaluation |
|---|---|
| IPCA and Selic | Daily checks aligned with publication calendars |
| PTAX | Every 15 minutes during publication windows and a daily closing check |
| ANP | Check files daily at 03:00 Brasília time and evaluate monthly reconciliation |

Polling detects available releases. Public freshness metadata must reflect successful imports and the original observation date. Confirm source limits and windows before enabling schedules.

## 11. Concurrency and consistency

Use a stable lock key for overlapping work on the same resource. For example, an operator retry and a scheduled import of the same ANP dataset must compete for the same lock. The number 1001 below is illustrative.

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
    A->>DB: Validate and publish
    A->>DB: pg_advisory_unlock(1001)
    DB-->>A: true
```

Reserve a single `pg` client for the session lock. Release the lock on success or failure before returning the client. Discard a connection if release is uncertain. Stop publication if the lock session is lost. Require direct connections or session pooling for this path. Enforce uniqueness and idempotence in addition to locking. See [ADR 0005](adr/0005-worker-execution.md).

### Large ANP imports

```mermaid
flowchart LR
    File[CSV / ZIP / XLSX] --> Stream[Decode and validate]
    Stream --> Batch[Bounded batches]
    Batch --> Stage[(Staging)]
    Stage --> Check{Complete and valid?}
    Check -->|Yes| Tx[Transactional publication]
    Check -->|No| Fail[Record failure]
    Tx --> Live[(Published data)]
    Live --> API[HTTP API]
```

Stream rows and slow input when persistence falls behind. Start benchmarks at 1,000 rows per batch. For 100,000 rows this means about 100 bulk inserts. Use staging scoped to the import attempt and validate the entire publication unit before promoting it. Small IBGE and BCB batches can use ordinary transactions. Evaluate PostgreSQL COPY only after measuring throughput.

## 12. Error handling and recovery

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

A new attempt links to the previous one. Reconcile interrupted RUNNING records after checking ownership. Log source, scope, timing, counts, outcome and correlation ID. Preserve the last successful update time after a failure.

| Condition | Handling |
|---|---|
| Timeout, network interruption, transient 5xx | Bounded exponential backoff with jitter. Evaluate waits of 5, 15 and 45 seconds. |
| Upstream 429 | Honor `Retry-After` when supplied and apply a retry budget. |
| SGS 400 or range-related 406 | Correct parameters or split the interval before retrying. |
| SGS 404 with missing values or PTAX empty result | Check provider message and calendar. Preserve an expected gap. Investigate unexpected gaps. |
| Invalid schema, corrupt file or conflicting row | Identify rejected records. Prevent incomplete publication and preserve prior data. |

Translate application errors centrally to JSON with status, stable code and actionable message. Reject invalid periods with 400. Return an empty collection for a valid query without matches and report the start of revision coverage for earlier cutoffs.

## 13. Security and access

Public data queries are free. Both modes expose the same data. RF-23 and RNF-15 define configurable initial limits.

| Mode | Per minute | Per day |
|---|---:|---:|
| Anonymous, per IP | 30 | 1,000 |
| Authenticated, per consumer | 120 | 10,000 |

```mermaid
flowchart TD
    Request[Public data request] --> Key{API key supplied?}
    Key -->|No| IP[IP quota]
    Key -->|Yes| Valid{Valid read key?}
    Valid -->|No| Denied[401]
    Valid -->|Yes| Consumer[Consumer quota]
    IP --> Limit{Both limits allow access?}
    Consumer --> Limit
    Limit -->|No| Retry[429 + Retry-After]
    Limit -->|Yes| Query[Execute query]
```

```mermaid
sequenceDiagram
    actor User as Consumer
    participant API as Access
    participant DB as PostgreSQL
    participant Mail as Resend
    User->>API: Request access by email
    API->>DB: Store expiring token verifier
    API->>Mail: Send verification link
    API-->>User: Generic acknowledgment
    Mail-->>User: Verification email
    User->>API: Confirm ownership
    API->>DB: Consume token and store key verifier atomically
    DB-->>API: Committed
    API-->>User: Display key once
```

Require HTTPS in production and pass read-only keys in headers. Verify email ownership for issuance, rotation and revocation. Restrict retries to authorized operators. Throttle invalid authentication and repeated email requests. Keep credentials, verification links and personal email addresses out of logs and errors. Token lifetimes, quota reset rules and counter storage across restarts remain open. See [ADR 0007](adr/0007-api-access-strategy.md).

## 14. API documentation

```mermaid
flowchart LR
    Zod[Zod schemas] --> Validation[HTTP validation]
    Zod --> Types[TypeScript types]
    Zod --> Registry[OpenAPI registry]
    Meta[Public operations and examples] --> Registry
    Registry --> Spec[OpenAPI 3.1]
    Spec --> UI[Swagger UI]
    Spec --> Tests[Contract tests]
    UI --> HTTP[Express]
```

Generate the contract in memory. Serve Swagger UI at `/api/docs` with public operations and fictitious credentials. The browser can inspect its specification. Omit a dedicated download route. Interactive calls use the same controls as other clients. Data and error responses use JSON. See [ADR 0006](adr/0006-openapi-generation.md).

## 15. Technology stack

Install incrementally with npm, separate runtime and development dependencies and commit `package-lock.json`. Verify exact versions, maintenance and compatibility when each capability is introduced.

| Area | Selection |
|---|---|
| Runtime and build | Node.js 24 LTS, TypeScript strict, ES Modules, NodeNext, tsx for development, tsc for builds, @types/node |
| HTTP | Express 5, @types/express, helmet, cors, express-rate-limit, native Fetch |
| Persistence | PostgreSQL, pg, @types/pg, drizzle-orm, drizzle-kit, versioned migrations |
| Contracts | Zod 4, @asteasolutions/zod-to-openapi (compatible line), swagger-ui-express, @types/swagger-ui-express |
| Files | node:stream, csv-parse, ExcelJS, unzipper. Validate streaming behavior against actual files. |
| Precision | PostgreSQL NUMERIC. Preserve decimals before conversion to JavaScript numbers. Evaluate decimal.js for arithmetic. |
| Jobs and access | node-cron, PostgreSQL advisory locks, node:crypto, Resend SDK |
| Logs | pino, pino-http, pino-pretty for local development |
| Tests | Vitest, Supertest, @types/supertest, @vitest/coverage-v8 |
| Code quality | ESLint, typescript-eslint, Prettier, eslint-config-prettier |
| Delivery | Docker, Docker Compose, Git, GitHub Issues, Actions and Releases |

## 16. Testing strategy

| Level | Location and evidence |
|---|---|
| Unit | Colocated `*.spec.ts`. Check normalization, decimal handling, revision identity, missing values and calendar gaps. |
| Integration | `tests/integration/` with Supertest and isolated PostgreSQL. Exercise migrations, competing sessions, staging rollback, retries, quotas and concurrent token use. |
| Contract | Controlled fixtures in `tests/fixtures/`. Validate actual HTTP responses against the generated contract. Simulate source failures. |
| Release | Run CI from a clean checkout, exercise the MVP checklist and measure HTTP latency during a representative ANP import. Add `tests/e2e/` when needed. |

## 17. Versioning strategy

Use small semantic commits and annotated Git tags. Align the package version and OpenAPI `info.version` with the software release, for example `0.1.0` and tag `v0.1.0`. Keep the OpenAPI format version (3.1) and HTTP route generation (for example `/api/v1`) independent of release numbers.

| Planned tag | Milestone |
|---|---|
| `v0.1.0` | Validated foundation, database and health check |
| `v0.2.0` | IPCA end to end |
| `v0.3.0` | Both Selic series |
| `v0.4.0` | USD/BRL closing and intraday |
| `v0.5.0` | Retailers and individual prices |
| `v0.6.0` | Official fuel aggregates |
| `v0.7.0` | Access controls and security |
| `v0.8.0` | Scheduled collection and recovery |
| `v0.9.0` | Stabilization, performance and documentation |
| `v1.0.0-rc.1` | Release candidate |
| `v1.0.0` | Published MVP and stable public contract |

During 0.x, contracts may evolve. From 1.0.0, use patch for compatible fixes, minor for compatible features and major for incompatible public changes. Publish initial GitHub Releases manually with English notes after validating each milestone. A release can follow the tag later. Evaluate GitHub Actions automation during CI setup. [Semantic Versioning](https://semver.org/) · [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases)

## 18. Architectural decision records

The seven accepted ADRs are maintained in English. Each records the context, alternatives, decision and consequences. Future changes should link to the decision they supersede.

| ADR | Decision summary |
|---|---|
| [0001](adr/0001-modular-monolith.md) | Keep one modular project, two processes and a shared PostgreSQL database. |
| [0002](adr/0002-architectural-layers.md) | Group by business module and apply four layers with manual injection. |
| [0003](adr/0003-data-synchronization.md) | Use source-specific incremental collection and reconciliation. |
| [0004](adr/0004-temporal-versioning.md) | Preserve revisions and reconstruct published data by successful collection time. |
| [0005](adr/0005-worker-execution.md) | Run a worker with session locks, bounded batches and staging. |
| [0006](adr/0006-openapi-generation.md) | Generate OpenAPI from Zod and expose public operations in Swagger UI. |
| [0007](adr/0007-api-access-strategy.md) | Offer anonymous access and optional keys verified through Resend. |

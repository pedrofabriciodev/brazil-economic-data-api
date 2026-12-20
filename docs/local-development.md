# Local development

## Structured logs

### Recover a failed import

Use the failed `import-worker` run ID from the log or `import_runs.id` and repeat the original command with `--retry-of`. Keep the original date bounds and file selection for a targeted replay. For example, `npm run import:selic -- --series selic-effective --retry-of <failed-run-id>`. Use the source's existing `--reconcile` option to recheck older IPCA, Selic or PTAX observations. To revisit older ANP data, select the survey dates or original workbook using the import command's existing flags. These commands require the operator's database credentials.

The retry records `retry_of_run_id` under the same job and uses the same advisory lock. Scheduled retries automatically link to the last failed worker attempt for that job. Once a new session owns the lock, it marks abandoned orchestration runs and their linked running provider imports as failed. Provider runs created before this linkage require separate inspection.

The API, worker and manual imports write Pino JSON events to stdout. The default `LOG_LEVEL` is `info`. HTTP responses include a server-generated `X-Request-Id`. Use that value to find request and key management events. Import events include a correlation ID, job, trigger, outcome and duration. When present, the orchestration `runId` links to `import_runs.id`, and the same correlation ID is stored in the run scope. Logs use route templates and selected fields, with credentials, request bodies, verification links and email addresses omitted.

## Optional API keys

Apply migrations and set `RESEND_API_KEY`, `RESEND_FROM` (a sender on a verified Resend domain) and `API_PUBLIC_BASE_URL`. Use HTTPS outside loopback. For local testing, send a JSON request to `POST /api/v1/access/requests` with `email` and an action of `issue`, `rotate` or `revoke`. Follow the verification link and confirm within 15 minutes. Issuance and rotation show the new key once. Send it in `X-API-Key` when querying public data. Omitting that header uses anonymous access. Rotation and revocation invalidate the previous key.

## Request limits

Anonymous reads use the client IP and default to 30 requests per UTC minute and 1,000 per UTC day. Authenticated reads use the consumer ID, even after key rotation, and default to 120 per minute and 10,000 per day. Override the four quota variables in `.env.example`. Both fixed windows must allow the request. Denied requests return JSON `429 RATE_LIMITED` with `Retry-After` in seconds until all exhausted windows reset. PostgreSQL stores the counters across application restarts and instances. Use synchronized system clocks. Active processes periodically remove counters older than the previous UTC day.

Invalid keys have a separate IP quota of 10 per minute and 100 per day. Valid keys can still use their consumer quota from that IP. Verification requests allow 5 per minute and 30 per day by IP, and 1 per minute and 5 per day per normalized email across all key actions. Email throttling keeps the generic enrollment response. Token redemption allows 10 per minute and 100 per day by IP.

Direct connections use the socket IP and ignore forwarded addresses. When deploying behind a reverse proxy, set `TRUSTED_PROXY_IPS` to the exact addresses of the trusted proxies. Configure the edge proxy to replace client-supplied forwarding headers.

## HTTP server

Use Node.js 24 and npm. Run `npm ci` to install the locked dependencies. The server runs with local defaults. To override them in PowerShell, copy the example if you do not already have a local `.env`.

```powershell
Copy-Item -LiteralPath .env.example -Destination .env
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `HOST` | `127.0.0.1` | HTTP listening address |
| `PORT` | `3000` | HTTP listening port |

Keep local credentials in the ignored `.env` file. The HTTP server and the database services can run independently at this stage.

Open Swagger UI at `http://127.0.0.1:3000/api/docs` after starting the server. Apply migrations first if the server is connected to PostgreSQL. The server generates OpenAPI 3.1 from the public Zod schemas and operation metadata, then embeds it in the Swagger UI page. Try requests anonymously or authorize an optional `X-API-Key`. The UI calls the same endpoints as programmatic clients, with the same access and rate limits.

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run the TypeScript server and restart it after changes |
| `npm run typecheck` | Check TypeScript types |
| `npm run lint` | Run ESLint |
| `npm run format:check` | Check formatting without rewriting files |
| `npm run build` | Compile the server into `dist/` |
| `npm start` | Start the compiled server after a build |

## Local PostgreSQL

Start Docker Desktop in Linux container mode, then run the development database from the repository root.

```powershell
docker compose up -d --wait postgres
docker compose ps
```

Start the separate database when you need to run integration tests.

```powershell
docker compose --profile test up -d --wait postgres-test
docker compose --profile test ps
```

| Environment | Address | Database | User | Local password |
| --- | --- | --- | --- | --- |
| Development | `127.0.0.1:5432` | `brazil_economic_data` | `economic_api` | `local_dev_only` |
| Tests | `127.0.0.1:5433` | `brazil_economic_data_test` | `economic_api_test` | `local_test_only` |

Both services use PostgreSQL 17 and publish their ports on the local loopback address. Use the test database for integration tests so setup and cleanup stay isolated from development data. The credentials in the table are for local use.

Stop the containers while keeping their data in separate named volumes.

```powershell
docker compose --profile test stop
```

## Monthly IPCA import

Start the development database and set `DATABASE_URL` as shown in `.env.example`. Run these commands from the repository root:

```powershell
npm run db:migrate
npm run import:ipca
```

The importer validates the IBGE metadata, discovers the available months and fetches the national monthly percentage change in batches of 12. This batch size is a project default. Results come from IBGE/SIDRA table 1737, variable 63, locality 1 at level N1. See the [source notes](data-sources.md) for coverage and attribution.

The command prints the run ID, observations read, revisions published and nonnumeric markers. An unchanged decimal keeps its original revision. A marker is recorded in the run scope with its period and raw text. It cannot replace a numeric observation. A successful run publishes revisions, marks the attempt completed and updates the checkpoint in one transaction.

Run the same command again to check for new months or changed source modification dates. Use `npm run import:ipca -- --reconcile` to recheck values even when the modification dates match. If another process publishes first, rerun the command against the latest checkpoint.

### PostgreSQL integration test

Run `npm run test:unit` for the colocated Vitest specifications. They use fixtures and controlled responses and run without PostgreSQL or network access.

Run the integration suite from the repository root:

```powershell
docker compose --profile test up -d --wait postgres-test
npm run test:integration
```

The command defaults to the local Compose test connection shown above. Each database-backed scenario creates a temporary database from `template0`, applies all versioned migrations and drops that database during cleanup. The test role needs `CREATEDB`, which the Compose test service provides. For a different test service, set `TEST_DATABASE_URL` to its dedicated `brazil_economic_data_test` connection. Provider responses use controlled fixtures.

To run unit and integration tests together, set `TEST_DATABASE_URL` and run `npm test`. The dedicated integration command always runs the PostgreSQL tests and reports a connection failure if the test service is unavailable.

### Continuous integration

GitHub Actions runs **Validate and test** on pull requests targeting `main` and on pushes to `main`. It uses Node.js 24 and `npm ci`, then runs formatting, lint, type checking, build, unit tests and integration tests. The integration step uses a disposable PostgreSQL 17 service with test-only credentials and controlled provider responses.

To exercise provider outage and recovery scenarios, run `npm run test:integration -- provider-outage selic ptax anp-import`. The fixtures simulate IBGE throttling and timeouts, BCB downtime and invalid ANP survey rows. The scenarios compare persisted HTTP results before and after failures and verify that recovery only publishes validated observations.

## Selic import and HTTP queries

Use the same migrated local PostgreSQL database and `DATABASE_URL` for the importer and HTTP server. Data and definitions come from Banco Central do Brasil, [SGS 432](https://dadosabertos.bcb.gov.br/dataset/432-taxa-de-juros---meta-selic-definida-pelo-copom) and [SGS 1178](https://dadosabertos.bcb.gov.br/dataset/1178-taxa-de-juros---selic-anualizada-base-252), licensed under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

```powershell
npm run import:selic
npm run import:selic -- --series selic-effective --overlap-days 60
npm run import:selic -- --series selic-target --reconcile
```

The first run starts at each series' official starting date. Requests cover at most ten years each. Later runs reread 30 calendar days by default, plus new dates. Each series commits its own revisions and checkpoint. If one series fails, rerun the command or select that series explicitly. Use `--end YYYY-MM-DD` to bound a backfill and `--reconcile` to rescan from the first date. End dates must cover the existing checkpoint and be at most today in São Paulo.

Query `GET /api/v1/indicators/{series}/observations` with `selic-target` or `selic-effective`. With no dates the response contains the latest available observation. Use both `from` and `to` for chronological history (up to 3,660 calendar days per request). For a single date set both to the same day. History pages default to 100 rows; `limit` accepts 1–366. Follow `nextAfter` with the same query and its value in `after`.

An optional `asOf` accepts an ISO timestamp with offset or a UTC calendar date inclusive through the end of the day. It filters by successful collection time. Before revision coverage begins, the data array is empty. The response includes `revisionCoverageStart`, the current `lastSuccessfulUpdate`, source series, attribution, and units. Queries use persisted data during an upstream outage. The API returns 400 for invalid filters, 404 for an unknown series and 503 when database access is unavailable.

## ANP individual fuel price import

For aggregate statistics, use `npm run import:anp-statistics` after applying migrations. It discovers official XLS, XLSB and XLSX releases. Each workbook commits independently. Conflicting rows for the same product, period and location are recorded in the import run's `scope.conflicts` and excluded from updates. Failed downloads or invalid workbooks are reported at the end of the run. Use `--file` to retry a downloaded official workbook.

Apply the migrations and point `DATABASE_URL` at the target PostgreSQL database. The command discovers semester CSV/ZIP archives and monthly releases on the [official ANP LPC catalog](https://www.gov.br/anp/pt-br/centrais-de-conteudo/dados-abertos/serie-historica-de-precos-de-combustiveis). Monthly files supplement periods without a complete semester release. The default range covers the five years ending today in São Paulo. A new import preserves existing surveys outside the range.

```powershell
npm run import:anp
npm run import:anp -- --from 2026-11-01 --to 2026-11-30
npm run import:anp -- --file "C:/Downloads/11-glp.csv" --from 2026-11-01 --to 2026-11-30
```

Bounds are inclusive and use survey dates. Reports reflect available surveys. Each file is validated in batches of up to 1,000 rows and commits independently. Its import run records the name, official URL when downloaded by the command, file checksum, date bounds and row counts. The survey identity is CNPJ, product and collection date. Reimporting an identical price leaves its revision unchanged.

When a file overlaps published surveys with different prices, the importer rolls back that file. Compare it with the official release and only use `--file ... --accept-corrections` after confirming the changes. Confirmed corrections append revisions. A malformed file or a conflict inside a file always fails its import. Repeating the command after resolving a failure preserves already imported releases.
## Scheduled imports

Apply migrations and run `npm run worker` in a separate process from `npm run dev`. Both use `DATABASE_URL`. Use a direct PostgreSQL connection or a session pool for the worker because each import holds an advisory lock on its database session. The manual import commands acquire the same locks.

| Job | São Paulo time |
| --- | --- |
| IPCA | Weekdays at 10:15 |
| Selic target | Daily at 19:20 |
| Effective Selic | Weekdays at 19:30 |
| PTAX | Every 15 minutes from 10:00 through 13:45 on weekdays, plus 18:20 |
| ANP individual surveys | Daily at 03:00 |
| ANP official statistics | Saturdays at 04:00 |

On startup the worker checks the latest scheduled slot for each job. If a successful worker run already covers that slot, it skips recovery. Otherwise it runs the importer from its existing checkpoint or normal initial range. After the first successful worker run, ANP individual collection revisits the interval starting 45 days before the previous successful run. Official ANP statistics recheck the workbook catalog each week.

Check `import_runs` under source code `import-worker` for the outcome of each worker or manual attempt. A competing attempt records `SKIPPED`. The next holder of a job's lock marks a previous interrupted orchestration attempt as failed. On shutdown, the worker stops scheduling and waits for in-flight imports before closing its pool.

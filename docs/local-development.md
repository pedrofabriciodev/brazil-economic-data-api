# Local development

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

Start and migrate the isolated test database. In a PowerShell session set `TEST_DATABASE_URL` to the test database connection string and run `npm test`. The IPCA database test uses controlled provider responses and rolls its changes back. Without this variable the suite skips that database test.

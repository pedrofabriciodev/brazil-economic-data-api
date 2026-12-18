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

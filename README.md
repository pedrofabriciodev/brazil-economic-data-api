# Brazil Economic Data API

[Português (Brasil)](README.pt-BR.md)

An open-source REST API project for exploring official Brazilian economic data. The planned API will let applications retrieve the latest available values, query historical periods, and trace each result to its source.

**Status: in development.** Clone the repository, run the API locally with PostgreSQL and explore its endpoints in Swagger UI at `/api/docs`. Scheduled imports and optional email-verified API keys are available for local use. A hosted instance is optional and subject to a zero-cost plan.

### Query monthly IPCA locally

Import IPCA with `npm run import:ipca`, then query `/api/v1/indicators/ipca-monthly/observations` for the latest stored month. Use `?from=2024-01-01&to=2024-03-01` for January through March. Dates match the first day of each reference month, inclusive. Add `asOf=2025-01-01` to select only revisions collected through that UTC day. The response reports `lastSuccessfulUpdate` and `revisionCoverageStart`, including for empty results.

History uses chronological order and supports up to 3,660 days per request. Use `limit` (1?366, default 100) and pass `nextAfter` as `after` with the same filters. A null cursor ends pagination. Keep the same `asOf` across pages to pin the revision cutoff. For IPCA, `from`, `to` and `after` must be the first day of a month. Invalid filters return HTTP 400 with `INVALID_QUERY`.

### Try the Selic API locally

`GET /api/v1/indicators` lists registered indicator series with definitions, units, frequency, source attribution and supported observation filters. A migrated database with no registered series returns `{"data":[]}`.

After importing the data with `npm run import:selic`, start the server with `npm run dev`. Use the port printed at startup.

```powershell
curl.exe "http://127.0.0.1:3000/api/v1/indicators/selic-target/observations"
curl.exe "http://127.0.0.1:3000/api/v1/indicators/selic-effective/observations?from=2024-01-30&to=2024-02-05"
```

The first query returns the latest stored target. The second returns effective rates published within the inclusive date range. Values are decimal strings in percent per year. See the [query parameters](docs/local-development.md#selic-import-and-http-queries) for pagination and revision cutoffs.

### Query USD/BRL PTAX locally

After applying migrations, run `npm run import:ptax`. The first import starts on July 1, 1994. Later runs revisit 30 calendar days by default. Use `-- --end 2024-02-05` to stop at a specific date, `-- --overlap-days 60` to change the overlap or `-- --reconcile` to recheck the entire history.

```powershell
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl"
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl?date=2024-02-05"
curl.exe "http://127.0.0.1:3000/api/v1/exchange-rates/usd-brl?view=closing&from=2024-02-01&to=2024-02-29"
```

These queries return the latest stored bulletin, all bulletins for one date, and daily closing rates for an inclusive range. Buy and sell are decimal strings in BRL per USD. Quotation times retain the source's fractional seconds. Days without quotes return an empty list. Closing ranges support up to 3,660 days and default to 100 rows per page. Use `limit` (1–366) and pass `nextAfter` as `after` for the next page. Any query accepts `asOf` as an instant with offset or an inclusive UTC date to retrieve the revisions collected by that cutoff.

### Import individual fuel prices locally

For official weekly and monthly statistics, apply migrations and run `npm run import:anp-statistics`. You can also import an official workbook with `npm run import:anp-statistics -- --file path/to/release.xlsx`. Query `/api/v1/fuels/statistics?frequency=monthly&level=state&from=2024-01-01&to=2024-12-31`. Supported levels are `country`, `region`, `state` and `municipality`. Filter by official `product`, `location` or `state` labels. Dates bound the period start. Pass `nextOffset` as `offset` for the next page. The API returns ANP's published retail statistics, including weighted means where applicable.

Query `GET /api/v1/fuels/prices` after importing ANP data. Filter by `cnpj` (14 digits), partial retailer `name`, exact `brand`, `state`, `municipality` or `product`. Use inclusive `from` and `to` dates up to 3,660 days, or omit both for the last 30 days. Results sort by survey date. Set `sort=price` with a single product for ascending price order. Pages default to 50 rows and accept `limit` up to 100. Pass `nextAfter` as `after` with the same effective dates, filters and sort.

After migrating PostgreSQL, run `npm run import:anp` to load the last five years of available ANP retail surveys. The importer reads official semester archives and newer monthly releases. It stores individual prices and their provenance in PostgreSQL. See the [ANP import guide](docs/local-development.md#anp-individual-fuel-price-import).

## Planned datasets

| Source | Data planned for the MVP |
| --- | --- |
| IBGE | National monthly IPCA inflation rate. |
| Banco Central do Brasil | Selic target and effective annualized Selic, plus USD/BRL PTAX buy and sell rates, closing quotes, and available intraday bulletins. |
| ANP | Surveyed retailer prices for regular and additive gasoline, ethanol, S10 and S500 diesel, GNV, and GLP. Official weekly and monthly aggregates will be available at the geographic levels published by ANP. |

See [Data sources](docs/data-sources.md) for series identifiers, coverage, and source details.

## API access

Errors use a JSON object with `error.code` and `error.message`. Use the HTTP status and code to handle failures. Invalid filters return `400 INVALID_QUERY`, unknown routes return `404 NOT_FOUND`, unavailable database connections return `503 DATABASE_UNAVAILABLE`, and unexpected errors return `500 INTERNAL_ERROR`.

- **Current and historical data.** Use the latest available value by default or select an earlier reference date or period. Where supported, `asOf` selects what the API had recorded by a given cutoff based on successful collection time.
- **Source and freshness.** Results will identify the source, unit, reference period, and last successful update. Queries will use stored data so existing records remain available during a source outage.
- **JSON and interactive documentation.** Open `http://127.0.0.1:3000/api/docs` to explore the generated OpenAPI 3.1 contract and try public operations. Use **Authorize** to send an optional API key. Interactive requests use the same quotas as other clients.
- **Free access with optional API keys.** Anonymous and verified consumers will access the same public data. Email-verified, read-only API keys will provide higher request limits.

| Access mode | Requests per minute | Requests per day |
| --- | ---: | ---: |
| Anonymous, per IP | 30 | 1,000 |
| With an API key, per consumer | 120 | 10,000 |

The limits are initial defaults and may change. When a limit is reached, the API will return HTTP `429` with a `Retry-After` header. See the [MVP scope](docs/mvp.md) and [access strategy](docs/adr/0007-api-access-strategy.md).

## Run the project locally

With Node.js 24 and npm installed, run these commands from the repository root.

```powershell
npm ci
npm run dev
```

Check that the local HTTP server is responding. Use the port printed at startup if you changed the default.

```powershell
curl.exe -i http://127.0.0.1:3000/health
```

`GET /health` returns HTTP `200` with an `application/json` body of `{"status":"ok"}`. It checks the HTTP process independently of the database and data providers. See the [local development guide](docs/local-development.md) for environment settings and database checks.

## Documentation and contributions

English is the primary documentation language. Portuguese reference versions are available for the project specifications.

| Topic | English | Português |
| --- | --- | --- |
| MVP scope | [Read](docs/mvp.md) | [Consultar](docs/mvp.pt-BR.md) |
| Requirements | [Read](docs/requirements.md) | [Consultar](docs/requirements.pt-BR.md) |
| Data sources | [Read](docs/data-sources.md) | [Consultar](docs/data-sources.pt-BR.md) |
| Architecture | [Read](docs/architecture.md) | [Consultar](docs/architecture.pt-BR.md) |
| Distribution and local operation | [Read](docs/production.md) | [Consultar](docs/production.pt-BR.md) |

Follow delivery in the [GitHub milestones](https://github.com/pedrofabriciodev/brazil-economic-data-api/milestones) and use [GitHub Issues](https://github.com/pedrofabriciodev/brazil-economic-data-api/issues) for bugs, questions about the project, and proposals.

## License

The project source code is available under the [MIT License](LICENSE). See the [data source documentation](docs/data-sources.md) for information about the underlying datasets.

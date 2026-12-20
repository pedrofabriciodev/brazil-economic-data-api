# Brazil Economic Data API — MVP

**Official English version** · [Português para consulta](mvp.pt-BR.md)

**F0.3 · Scope approved.** This document defines the first public release. The checklist tracks evidence of delivery. New feature proposals go to the backlog for later releases.

## What a consumer can do

Explore official Brazilian economic series, retrieve the latest available values and query historical periods. Each result identifies the measure, unit, source and relevant dates. Consumers can check how fresh the data is and reconstruct what the API knew at a selected cutoff.

The [requirements](requirements.md) define behavior and acceptance scenarios. [Data sources](data-sources.md) records coverage, import strategies and remaining checks for each provider.

## Included in the first release

| Area | Delivery | Requirements |
|---|---|---|
| IBGE | National monthly IPCA percentage change | RF-11 |
| BCB · Selic | Copom target and effective Selic annualized on a 252-business-day basis | RF-12 |
| BCB · USD/BRL | Buy and sell closing rates from the first available date on or after 1994-07-01, available intraday bulletins and latest quote | RF-13, RF-34, RF-35 |
| ANP · Retailers | Seven products, retailer lookup, price history, geographic and brand filters, sorting and survey dates | RF-14, RF-15, RF-36–RF-38, RF-40, RF-41 |
| ANP · Aggregates | All available official weekly and monthly figures for Brazil, regions, states and municipalities | RF-39 |
| Data operations | Validation, normalization, idempotent imports, traceable revisions, scheduling, reconciliation and authorized retries | RF-01–RF-10, RF-24, RF-25 |
| REST | Catalog, inclusive date filters, pagination, consistent errors, health check and interactive documentation | RF-16–RF-21 |
| Access | Free public queries, optional read-only keys, email verification, rotation, revocation and quotas | RF-22, RF-23, RF-31, RF-32 |

The initial ANP retailer import covers the preceding five years. Preserve that history as new surveys arrive. For every provider, `asOf` uses successful collection time. An older reference period first imported today gains revision coverage today.

## Access and formats

Both modes have the same public data. The initial RF-23 quotas are configurable under RNF-15. Reaching either limit returns HTTP 429 with `Retry-After`.

| Mode | Per minute | Per day |
|---|---:|---:|
| Anonymous, per IP | 30 | 1,000 |
| Authenticated, per consumer | 120 | 10,000 |

Verify email ownership before issuing, rotating or revoking a key. Verification links expire and work once. Data and error responses use JSON only. Swagger UI at `/api/docs` receives the public OpenAPI 3.1 contract generated in memory from Zod schemas and operation metadata. The browser can inspect that contract even without a separate download endpoint.

## Release checklist

The MVP is distributed through the repository for local execution. A hosted instance is optional and must fit the zero-cost policy. [Distribution plan](production.md)

Apply RNF-01–RNF-15 and RN-01–RN-21 throughout delivery. Check each item against the running service and test results before release.

- [ ] All three sources populate the catalog. Verify units, precision, coverage and attribution against source samples.
- [ ] Scheduled imports, concurrent retries and reconciliation preserve uniqueness and revision history. Logs identify failed batches and their retries.
- [ ] Verify filters, sorting, pagination, latest values and `asOf`. During a simulated source outage, stored data and the last successful update remain available.
- [ ] Test anonymous and authenticated access, email verification, key rotation and revocation, both quota windows and denial of administrative access to consumers. Check secret protection and verify HTTPS for any hosted instance.
- [ ] Run the acceptance scenarios, unit tests and integration tests in CI. Check API behavior against OpenAPI and run a query in the local Swagger UI.
- [ ] Verify local setup from a clean checkout and run versioned migrations against an empty PostgreSQL database. Meet the latency targets agreed under RNF-12 for a documented workload.
- [ ] Confirm reuse obligations, update the README and bilingual documentation, and verify the local health check and runnable examples.

## Later releases

RF-26–RF-30 cover analytics and complete revision listings. RF-33 covers the consumer web frontend. Additional datasets, continuous market quotes and CSV or Excel exports remain backlog candidates.

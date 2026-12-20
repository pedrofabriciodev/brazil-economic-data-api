# Distribution and local operation

**Official English version** · [Português para consulta](production.pt-BR.md)

The MVP is distributed as a public repository and runnable locally. The hosting budget is **zero**. A hosted instance is optional if a free plan can provision and run the API, the independently scheduled worker and persistent PostgreSQL together at no cost. The release can be completed and demonstrated from a clean clone. [Architecture decision](adr/0008-production-hosting.md)

## Run locally

Use Node.js 24, npm and Docker Compose on your own machine. PostgreSQL runs in the local Compose service. Apply migrations to the local database, then run manual imports to populate it. Start `npm run dev` to serve the API and use `/api/docs` on the configured address and port. Run `npm run worker` in a separate terminal when you want automatic updates. The worker uses the same local database and needs a direct PostgreSQL connection for its session locks. Anonymous queries and automated tests work without a Resend account. [Local setup and commands](local-development.md)

## Optional hosted instance

A free host would need enough persistent storage for the backfill, a worker that can stay active on schedule and PostgreSQL with direct or session-mode connections. Before enabling a public hostname, verify the plan limits, HTTPS, backups, recovery, provider reuse obligations and the billing conditions. GitHub Pages can publish static project material. Render's free PostgreSQL expires after 30 days. Oracle may reclaim idle Always Free compute instances. These options do not establish a sustainable hosted instance for this release. [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages) · [Render free plans](https://render.com/docs/free) · [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## Local sizing measurement

Run `node --import tsx tests/benchmarks/local-sizing.ts` with the Compose test database available. The benchmark creates an empty temporary database, applies the versioned migrations and discards it when finished. It uses synthetic survey files with 500 retailers, 28 days per month and seven products. It imports 98,000 rows, measures reads and repeats the read workload while the importer adds another 98,000 rows. Eight concurrent HTTP clients request 50 rows, half scoped to a retailer CNPJ and half sorted by price for one product in one state. A higher fixture-only quota keeps the normal quota middleware in the request path. API and importer share one Node process in this local measurement. The measurements describe this fixture and workstation. Full historical volume and the memory required by legacy spreadsheets still need a separate check.

| Workload on local PostgreSQL 17 | Requests | HTTP p50 | HTTP p95 |
| --- | ---: | ---: | ---: |
| Retailer history before import | 40 | 39 ms | 72 ms |
| State and product by price before import | 40 | 56 ms | 116 ms |
| Retailer history during import | 719 | 45 ms | 126 ms |
| State and product by price during import | 359 | 105 ms | 197 ms |

The concurrent phase took 10.5 seconds. The retail table and its indexes used 37.7 MiB at 98,000 rows and 79.4 MiB at 196,000 rows, about 425 bytes per row in the larger sample. Extrapolating the previously sampled 90,998 official observations in November across 60 months gives about 5.46 million observations and 2.2 GiB for their base rows and indexes at that density. Allow extra local disk space for revised values, aggregate workbooks, PostgreSQL WAL and temporary staging. Check actual relation sizes after the initial load. The interrupted legacy ANP workbook downloads leave full aggregate coverage and storage unverified. [ANP sample and coverage](data-sources.md)

## F7.2 local release verification

From a clean clone, install dependencies from the lockfile, start PostgreSQL, apply all migrations and run controlled imports. Verify health, Swagger UI, a populated query, the worker's schedule and operator retries. Run CI, document how to reproduce the demo and test restoring a local backup if the data is worth retaining. Keep HTTPS and external availability checks for a future hosted instance. [Release checklist](mvp.md)

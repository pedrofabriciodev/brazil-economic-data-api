# Brazil Economic Data API requirements

**Official English version** · [Português para consulta](requirements.pt-BR.md)

This document describes planned behavior. Keep identifiers aligned across both editions. See [Data sources](data-sources.md) for integration decisions and sample responses.

## Release scope

The MVP covers IBGE, Banco Central do Brasil (BCB) and ANP. Build and test each integration incrementally, starting with IPCA. The first public release requires all three sources, historical queries with revisions, API keys and rate limits. Later increments can add datasets and analytics.

Both access modes are free. The [approved MVP scope](mvp.md) defines release criteria and priorities. Data and error responses use JSON. The consumer web frontend is planned for a later release.

## MVP functional requirements

### Imports and history

- **RF-01** Validate official records before publishing them. Identify rejected records and the reason for rejection.
- **RF-02** Return historical observations for a selected series in chronological order.
- **RF-03** Identify the source, series, reference period, unit and applicable geographic scope of each result.
- **RF-04** Allow safe retries of the same import without duplicating observations or revisions.
- **RF-05** Record source, scope, start, end, outcome, counts and failure details for each attempt.
- **RF-06** Preserve previous versions when an observation changes.
- **RF-07** Return the latest successfully collected version of each observation by default.
- **RF-08** Accept an optional `asOf` cutoff to reconstruct the data available to the API at that time.
- **RF-09** Normalize dates, units, numeric values and geographic identifiers while preserving their meaning.
- **RF-10** Report the last successful update and the start of revision coverage for the requested series.

### Data and discovery

- **RF-11** Provide the national monthly IPCA percentage change from IBGE.
- **RF-12** Provide the Copom Selic target (SGS 432) and the effective Selic annualized on a 252-business-day basis (SGS 1178) as separate daily series in percent per year.
- **RF-13** Provide daily PTAX closing buy and sell rates in BRL per USD from the first available quote on or after 1994-07-01.
- **RF-34** Provide the available USD/BRL opening and intermediate bulletins for a selected day, including both rates, bulletin type and source timestamp.
- **RF-35** Return the most recent successfully collected USD/BRL bulletin by quotation time, including its type, timestamp and both rates. Apply any `asOf` cutoff before selecting the latest bulletin.
- **RF-14** Provide ANP retail prices for regular and additive gasoline C, hydrated ethanol, diesel B S10 and S500, natural gas for vehicles (GNV) and 13 kg LPG cylinders (GLP P13).
- **RF-15** Support state and municipality filters where available. Document geographic coverage by series.
- **RF-36** Find surveyed retailers by name or CNPJ, including fuel stations and LPG retailers.
- **RF-37** Return the consumer sale price by retailer, product, unit and survey date.
- **RF-38** Provide retailer price history. Initially load the preceding five years of available observations and retain them as new observations arrive.
- **RF-39** Provide all available official weekly and monthly retail aggregates by country, region, state and municipality, including mean, minimum, maximum and sample count where published.
- **RF-40** Filter retailers by brand, product and location.
- **RF-41** Support sorting by survey date and by price within a comparable product and unit.
- **RF-16** List series with definitions, frequency, units, source attribution and supported filters.

### REST and access

- **RF-17** Accept inclusive reference period bounds and validate them against the series frequency.
- **RF-18** Paginate large results in a stable order. Enforce page size and query range limits.
- **RF-19** Return consistent errors with HTTP status, stable error code and actionable message.
- **RF-20** Provide a health check with minimal service status information.
- **RF-21** Generate OpenAPI 3.1 in memory from Zod schemas and operation metadata. Serve public operations through Swagger UI at `/api/docs` without a dedicated specification download route. Document authentication, quotas, filters and errors. Apply normal access controls to interactive requests.
- **RF-22** Allow anonymous queries without registration. Accept an optional read-only API key in a request header. Both modes expose the same public data, including `asOf` and fuel queries.
- **RF-23** Initially allow 30 requests per minute and 1,000 per day per anonymous IP, and 120 per minute and 10,000 per day per authenticated consumer. Enforce both limits. Throttle invalid authentication attempts and document retry rules.
- **RF-31** Automate free enrollment by email. Send a verification link, limit repeat requests and use the same public acknowledgment for new and registered addresses.
- **RF-32** Require proof of email ownership to rotate or revoke keys. Document how to replace a compromised key.

### Scheduled collection and recovery

- **RF-24** Automatically run imports on a schedule aligned with each source's publication cycle.
- **RF-25** Allow authorized operators to reprocess failed imports and trace retries.

## Post-MVP increments

- **RF-26** Calculate changes between comparable periods.
- **RF-27** Calculate cumulative values using each indicator's methodology.
- **RF-28** Compare compatible indicators over aligned periods.
- **RF-29** Calculate descriptive statistics over selected observations.
- **RF-30** List all revisions of an observation in a single query.
- **RF-33** After the MVP, provide a web frontend that uses the public API so visitors can browse indicators and query historical data by period without writing code or registering.

## Quality requirements

- **RNF-01** Serve stored data during source outages without calling upstream services on the query path.
- **RNF-02** Enforce version uniqueness even during concurrent imports.
- **RNF-03** Verify response bodies, errors and parameters against OpenAPI in integration tests.
- **RNF-04** Require HTTPS in production. Generate unpredictable API keys and verification tokens. Display each new key once and store only secure verifiers for both kinds of secret. Keep API keys out of URLs. Protect enrollment data and exclude credentials, verification links and personal email addresses from logs, errors and version control. Validate input and bound queries in both access modes.
- **RNF-05** Preserve source decimal precision through import, storage and retrieval.
- **RNF-06** Trace each version to its source and successful import.
- **RNF-07** Isolate source-specific parsing from query logic.
- **RNF-08** Run automated tests with controlled samples independent of live sources.
- **RNF-09** Prevent failed or incomplete batches from replacing published data.
- **RNF-10** Log imports, access denials and key management events in structured form with correlation identifiers.
- **RNF-11** Document and verify local setup from a clean checkout.
- **RNF-12** Measure query latency under a documented workload. Set targets after defining data volume, concurrency and infrastructure.
- **RNF-13** Preserve compatibility within a public API version.
- **RNF-14** Verify that adding a source preserves existing series contracts and tests.
- **RNF-15** Make all four quota values configurable without source code changes. Review the defaults against load tests and usage before adjusting them.

## Business rules

- **RN-01** Every observation belongs to an official series and includes all dimensions needed to identify it, such as product and location.
- **RN-02** Each observation has a reference period at the series frequency.
- **RN-03** Repeating the current value creates no revision.
- **RN-04** A change creates a revision even when the new value matches an older version.
- **RN-05** At most one version applies per observation at any instant.
- **RN-06** Omitting `asOf` selects the latest successful version per observation.
- **RN-07** Use successful collection time for `asOf`. Proposed cutoff for YYYY-MM-DD is the end of that day in UTC, capped at request time for today.
- **RN-08** The start period must precede or equal the end period.
- **RN-09** A failed batch preserves the previous data and last successful update time.
- **RN-10** Distinguish reference period, official publication time when available, and collection time. Revision coverage starts with the first successful collection, including for historical backfills.
- **RN-11** Accept negative values where the series definition permits them.
- **RN-12** Preserve the distinction between zero and missing data.
- **RN-13** Assess gaps against each series' calendar and frequency. Never synthesize a missing quote.
- **RN-14** Preserve the currency, unit and historical context of observations, including applicable methodology changes.
- **RN-15** Treat distinct intraday bulletins as separate observations. A correction to the same bulletin creates a version under RN-04.
- **RN-16** Preserve the source bulletin type and full timestamp precision. Multiple intermediate bulletins may occur on the same day.
- **RN-17** Preserve the source unit and package size. Distinguish liters, cubic meters and 13 kg cylinders.
- **RN-18** Preserve ANP's published aggregate values, geographic scope, frequency and applicable weighting method.
- **RN-19** Identify the ANP survey date for each price separately from the API collection time used by `asOf`.
- **RN-20** Issue an API key only after successful verification of the consumer's email address.
- **RN-21** Each verification token expires and can authorize its intended action only once, including under concurrent requests.

## MVP acceptance scenarios

Use synthetic fixtures for each source. The numbers below are test values.

1. Import one series per source and verify metadata, precision and period boundaries. Check that ANP product and location filters exclude unrelated observations.
2. Collect 0.45, 0.45, 0.47 and 0.45 on four consecutive days for one observation. Expect three versions. Day two returns 0.45, day three returns 0.47 and the default returns 0.45.
3. Return HTTP 400 for reversed periods or invalid or future cutoffs. Return an empty collection for a valid query with no matches. For cutoffs before coverage, explicitly report the coverage start.
4. Retry concurrently, interrupt a batch and simulate an outage. Verify uniqueness, traceable failures and continued access to the last successful data.
5. Run the same public query without a key and with a valid key. Expect HTTP 200 and identical data. Expect HTTP 401 for an invalid or revoked key. Verify that anonymous users and consumer keys cannot perform administrative actions.
6. Exhaust each quota separately. Expect HTTP 429 and `Retry-After`. Verify that a valid key still works from an IP that exhausted its anonymous quota and that other consumers retain their quotas.
7. Request, rotate and revoke a key. Verify replacement access, rejection after revocation, protection against managing another consumer's keys and absence of secrets in logs.

8. Simulate each source's scheduled time. Verify that the corresponding import starts automatically and records its outcome.
9. Simulate a failed import. Verify that a consumer key cannot trigger reprocessing. Have an authorized operator retry the same scope after recovery. Confirm that the retry links to the failed attempt and creates no duplicate observations or revisions.
10. Import a weekend with a Selic target and no effective rate. Preserve the target and leave the effective series empty for those dates.
11. Import an opening, three intermediate bulletins and a closing, including two in the same second. Preserve all five. A closing query returns only the closing rates. Replaying an older bulletin leaves the latest quote unchanged.
12. Reprocess a BCB collection window with one correction. Only the changed observation gains a version. An earlier `asOf` returns the value available before the correction.
13. Replay overlapping monthly and semester files. Verify one observation per identical record, distinct products for the same retailer and date, and retention after the original five-year window advances.
14. Check weekly and monthly figures against source fixtures, including a weighted state mean that differs from the simple mean. Verify that a 13 kg cylinder keeps its unit.
15. Open `/api/docs` anonymously, run a public query and check quota enforcement. Verify that the browser receives only public operations and examples with fictitious credentials.
16. Request access with a new and a registered address. Check equivalent acknowledgments and request throttling. Verify that pending, expired or reused links cannot issue a key. Redeem one valid link concurrently and expect exactly one successful redemption.
17. For each RF-23 limit, allow the last eligible request and reject the next with HTTP 429 while the other limit still allows access. Check recovery after the applicable reset and repeat with different configured values.
18. Verify that successful data responses and API errors use JSON and match the generated contract. Test key rotation and revocation with and without valid proof of email ownership.

## Open decisions

- Check remaining source-specific issues in [Data sources](data-sources.md), including attribution and reuse terms.
- Define the email delivery service, token lifetime, verification request limits, quota windows and reset rules, query limits, cutoff timezone and coverage errors.

## Security references

- [OWASP REST Security Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- [OWASP API4 — Unrestricted Resource Consumption](https://owasp.org/API-Security/editions/2023/en/0xa4-unrestricted-resource-consumption/)

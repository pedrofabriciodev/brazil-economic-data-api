# ADR 0003 — Select synchronization by source and reconcile history

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

A full reload on every run repeats costly work. Fetching only the newest period misses backfills and corrections. In the IBGE sample, 342 of 564 periods shared one modification date. BCB samples provided no equivalent field. ANP releases can overlap (RF-04, RF-24, RF-25).

## Decision

Backfill available history according to the source coverage rules. Recheck changed IBGE periods and missing observations. For BCB, overlap the last successful collection with a configurable rolling window per series. Respect the SGS ten-year limit on daily queries and keep the PTAX closing quote unique across endpoints.

Import the preceding five years of individual ANP surveys initially and retain the accumulated history. Import the complete available official aggregate series. Preserve file provenance and official weighting. Reconcile older history periodically for every provider. Advance progress only with successful publication.

## Alternatives considered

A single generic synchronization algorithm would hide differences between date filters, publication metadata and file replacement. Full reloads remain useful as targeted reconciliation jobs.

## Consequences and verification

A source modification triggers comparison. A changed value triggers a revision. Overlapping sources with contradictory observations require investigation before publication. Validate the ANP candidate key across older releases. Test replay after partial failure, calendar gaps and overlapping files. Tune lookback and reconciliation periods against measurements.

[Source-specific evidence and open questions](../data-sources.md) · [Temporal versioning](0004-temporal-versioning.md)

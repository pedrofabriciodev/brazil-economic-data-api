# ADR 0004 — Select revisions by successful collection time

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

Consumers need historical periods and a way to reproduce what was available at an earlier cutoff (RF-06 through RF-08). A source may supply only the latest version. A source modification date can describe many periods.

## Decision

Identify the observation using its series and relevant dimensions, including period, geography, retailer or bulletin as applicable. Preserve distinct intraday bulletins at source precision. Compare the validated incoming value with the current version. Preserve unchanged versions and append corrections, including reversions to a prior value.

At a cutoff, select the latest successfully published collection per observation at or before that cutoff. Apply the cutoff before selecting the latest PTAX bulletin. Record publication and modification metadata separately. Report when revision coverage begins.

## Alternatives considered

Overwriting removes the evidence needed for temporal queries. Using official publication dates requires trustworthy historical vintages for every source. A full event store adds unnecessary replay logic.

## Consequences and verification

Storage grows with genuine changes. Enforce a single current version per identity during concurrent writes. Preserve sufficient ordering for successful publications. Finalize date-only cutoff semantics and the database constraints during modeling.

| Synthetic collection | Value | Version visible after collection |
|---|---:|---|
| Day 1 | 0.45 | 1 |
| Day 2 | 0.45 | 1 |
| Day 3 | 0.47 | 2 |
| Day 4 | 0.45 | 3 |

An import of a past month on day 1 cannot reconstruct earlier vintages. Test with synthetic corrections because IBGE excludes IPCA from scheduled revisions.

[Business rules and scenarios](../requirements.md#business-rules)

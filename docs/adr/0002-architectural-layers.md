# ADR 0002 — Organize business modules into four layers

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

IPCA, Selic, PTAX and fuels differ in format, calendar and observation identity. A change in a provider response should stay local to its integration (RNF-07, RNF-14).

## Decision

Group code under indicators, exchange-rates, fuels, access and imports. Add Domain, Application, Infrastructure and Presentation directories as concrete responsibilities emerge. Domain owns invariants. Application coordinates use cases and defines ports. Infrastructure implements adapters and repositories. Presentation translates HTTP input, output and errors.

Use manual dependency injection and typed mapping functions. Compose dependencies at process startup and extract factories where construction repeats. Use focused repositories for history and bulk writes. Keep source parsing in the respective business modules.

## Alternatives considered

Global layer folders scatter changes to a single feature. A flat feature folder is simple initially but obscures dependencies as use cases grow. A generic CRUD repository cannot express version selection and publication cleanly.

## Consequences and verification

Ports add code, so introduce them at real boundaries. Unit tests can run with controlled providers. Test SQL behavior separately against PostgreSQL. Revisit Strategy when two integrations expose genuinely interchangeable policies.

[Requirements](../requirements.md) · [Module overview](../architecture.md#5-module-boundaries)

# ADR 0008 — Distribute a locally runnable MVP

**Accepted · F7.1** · [Distribution plan](../production.md) · [Português para consulta](../production.pt-BR.md)

## Context

The MVP needs persistent PostgreSQL and separate API and worker processes. The worker uses session-scoped advisory locks. Historical ANP imports require memory and temporary disk space. The maintainer has set a zero hosting budget.

## Decision

Release the project on GitHub for local execution. PostgreSQL runs in Docker Compose and the API and worker run with their documented commands. A clean clone and reproducible examples satisfy the MVP distribution goal. A publicly hosted instance remains optional and requires a verified zero-cost plan.

## Alternatives and consequences

An online instance would simplify demonstrations and requires persistent storage and a worker that runs on schedule. Before adopting one, verify the free tier's limits and billing rules and exercise HTTPS and backup recovery. F7.2 verifies the local setup, import, Swagger UI and a runnable example. [Distribution and verification](../production.md) · [Worker execution](0005-worker-execution.md)

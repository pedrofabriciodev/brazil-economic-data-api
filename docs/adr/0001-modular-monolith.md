# ADR 0001 — Keep a modular monolith with two entry points

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

The MVP combines an HTTP API, imports from three institutions, email verification and historical queries. One maintainer will operate the service. Large ANP imports have a different resource profile from small interactive queries. Consumers must still reach stored data during an upstream outage (RNF-01).

## Decision

Keep one Node.js and TypeScript repository, shared business modules, one release and one PostgreSQL database. Build the API and import worker as separate processes. Use Docker Compose for local services and Docker for both application processes in production. Module owners control writes to their data. Cross-module calls go through application contracts.

Choose database hosting in Phase 7. A managed PostgreSQL provider is compatible with this design if its connection mode supports the worker's session locks.

## Alternatives considered

A single HTTP process with embedded jobs makes local execution simpler but couples request latency and restarts to imports. Independent microservices allow separate releases at the cost of network contracts, distributed failure handling and more infrastructure.

## Consequences and verification

Shared migrations keep local transactions available. Budget combined connections and monitor CPU, memory and I/O during a representative import. Reconsider service extraction if independent scaling or release needs justify the operational cost.

[Worker execution](0005-worker-execution.md) · [Docker Compose](https://docs.docker.com/compose/)

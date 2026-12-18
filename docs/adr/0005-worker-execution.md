# ADR 0005 — Isolate imports and coordinate publication with PostgreSQL

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

Processing large surveys can delay HTTP handling. A scheduled run and an operator retry can overlap. A late failure must preserve the previous published set (RNF-02 and RNF-09).

## Decision

Start node-cron in the worker. Check missed periods and interrupted attempts on startup. Use the same resource key for competing jobs. Reserve a pg client and acquire a nonblocking session advisory lock. Record SKIPPED on contention. Keep the same session for lock ownership, guard publication against session loss and explicitly unlock before releasing the client. Destroy a client with uncertain lock state. Require session pooling or a direct connection.

Stream large inputs with backpressure into staging scoped to the attempt. Verify completeness, then publish changes and synchronization progress transactionally. Use ordinary transactions for small batches. Link retries to prior attempts, classify transient errors and bound backoff.

## Alternatives considered

An in-process overlap guard covers one scheduler. A transaction lock would require a transaction spanning the whole job. Directly committing each batch to public tables can expose partial data. A distributed queue adds infrastructure before its need has been demonstrated.

## Consequences and verification

Reserve pool capacity for locks and other work. Maintain uniqueness constraints because advisory locks require cooperation. Test contention with two sessions, connection loss, failed staging, restart recovery and concurrent HTTP traffic. Benchmark 1,000-row batches before tuning. Select staging cleanup and abandoned-run thresholds during implementation.

[PostgreSQL advisory locks](https://www.postgresql.org/docs/current/explicit-locking.html#ADVISORY-LOCKS) · [pg pool lifecycle](https://node-postgres.com/apis/pool) · [node-cron scheduling](https://nodecron.com/scheduling-options.html)

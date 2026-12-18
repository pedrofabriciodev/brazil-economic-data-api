# ADR 0006 — Generate OpenAPI 3.1 from public Zod schemas

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

Consumers need interactive examples and a consistent contract. The project may later supply test cases to a separate OpenAPI-based testing platform. Maintaining duplicate schemas invites drift (RF-21, RNF-03).

## Decision

Combine Zod 4 HTTP schemas with explicit operation metadata using a compatible zod-to-openapi generator for OpenAPI 3.1. Include methods, paths, examples, response schemas, errors and optional key authentication. Supply the generated object to Swagger UI at `/api/docs` in memory. Omit a dedicated download route. Only public operations enter the registry. Keep internal data-source formats separate.

An internal export can reuse the generated object if required by future tooling.

## Alternatives considered

Hand-written YAML enables independent contract design but duplicates validation definitions. Route annotations keep documentation nearby but leave type and example consistency largely manual.

## Consequences and verification

Visitors can inspect the contract delivered to their browsers. Use fictitious credentials and enforce the same quotas and authorization for interactive requests. Integration tests must compare actual HTTP behavior with the contract, including errors and filters. Check generator compatibility when upgrading Zod.

[Zod to OpenAPI](https://github.com/asteasolutions/zod-to-openapi) · [Swagger UI configuration](https://swagger.io/docs/open-source-tools/swagger-ui/usage/configuration/)

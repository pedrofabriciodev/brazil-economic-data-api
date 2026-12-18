# ADR 0007 — Offer anonymous access and verified read-only keys

**Accepted · 2026-12-18 · F0.4** · [Architecture](../architecture.md) · [Resumo em português](../architecture.pt-BR.md)

## Context

Visitors should be able to explore public data without signup. Integrations need larger quotas. The project needs revocation and controls for abuse without requiring a full password-based account system.

## Decision

Allow the same public data in both modes. Apply the configurable RF-23 defaults per IP for anonymous access and per consumer for verified access. Enforce both minute and daily limits, including Swagger UI requests. Return 401 when a supplied key is invalid or revoked. Return 429 with Retry-After on quota exhaustion.

Use a Resend adapter for email verification. Require proof of ownership before issuing, rotating or revoking keys. Generate unpredictable secrets with node:crypto. Store secure verifiers and consume each expiring token atomically with its authorized action. Show each issued key once. Use HTTPS in production and redact sensitive information. Limit repeat verification requests and invalid authentication attempts.

## Alternatives considered

Anonymous-only access makes per-consumer quotas and individual revocation difficult. Requiring keys for every query adds friction. Manual approval creates an operator bottleneck. Password accounts add recovery and credential management obligations.

## Consequences and verification

IP quotas can affect shared networks. Validate proxy handling before deployment. Choose counter storage and reset rules with restart behavior in mind. Test concurrent token redemption, invalid keys, quota isolation, revocation and equivalent enrollment acknowledgments. Consumer keys cannot grant administrative access.

[Access requirements](../requirements.md#rest-and-access) · [OWASP REST security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)

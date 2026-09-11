# ADR-001: Own the Local Agent Runtime

## Status

Accepted

## Date

2026-06-30

## Context

The product goal is a ClinkBill-style customer-service Agent for SaaS payment support, with stable interfaces for web UI, Java services, TypeScript clients, Python jobs, QA automation, experiments, and future internal agents.

The package must be independently movable with the workspace and runnable
without outside runtime dependencies.

## Decision

Own the package runtime in `services/gateway`,
package config in `config/`, and package contracts in
`docs/contracts/`. Package-specific knowledge and skills
live inside ``.

The default Agent engine is `native-assembled`. The answer source is local deterministic composition over local knowledge, local billing fixtures, local policy, and local handoff state.

## Consequences

- Public callers depend on `/v1/assistant/*`, `/v1/inbox/messages`, and OpenAPI.
- Runtime code does not perform model, billing, inbox, or handoff network calls.
- Future internal agents and skills must be declared in portable owned directories.
- Any new adapter must be explicitly introduced as a separate product decision with tests and documentation.

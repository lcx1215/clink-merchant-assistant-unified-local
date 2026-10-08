# ADR-001: Ship a Portable Support Agent Runtime

## Status

Accepted

## Context

The Agent should be usable across host applications and support domains. A
deployment supplies its model, knowledge, and any trusted identity or business
data adapters; the Agent must not assume a particular vendor, product, or
frontend.

The local profile must also run without external credentials or services, so
the runtime can be inspected and evaluated before deployment wiring exists.

## Decision

- Own the HTTP runtime in `services/gateway/`, its configuration in `config/`,
  and stable interfaces in `docs/contracts/`.
- Keep model, knowledge, identity, business data, and durable storage behind
  replaceable adapters.
- Make the default local profile use example knowledge and process-memory
  storage. External adapters activate only when explicitly configured.
- Let the model draft answers from authorized context; deterministic backend
  code retains identity, access, citation, safety, and execution authority.

## Consequences

- Host applications integrate through the implemented `/v1/*` routes and
  schemas documented in the repository API overview and tests.
- A model and a knowledge base are sufficient for grounded answers; account
  lookups, durable memory, and UI-specific context are optional integrations.
- Local conversations are not persisted across process restarts.
- New adapters must preserve the public contract and backend-owned boundaries.

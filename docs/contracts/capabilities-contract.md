# Capabilities Contract

This document describes a proposed high-level capabilities manifest. The
package does not expose a capabilities endpoint. The implemented HTTP API has a
shipped [OpenAPI 3.1 contract](../api/openapi.json); the high-level discovery
manifest described here remains a proposal.

## Planned endpoint (not implemented)

Canonical:

```text
GET /v1/assistant/capabilities
```

Internal-agent compatible:

```text
GET /v1/agent/capabilities
```

If a capabilities endpoint is implemented later, these aliases should return the
same `agent.capabilities.v1` envelope. Do not call either path today.

## Shape

```json
{
  "schema_version": "agent.capabilities.v1",
  "package": {
    "id": "customer-support",
    "entry_agent": "customer-support/default",
    "name": "Customer Support Ask Assistant",
    "version": 1
  },
  "public_contract": {
    "api_version": "v1",
    "transport": "HTTP JSON",
    "runtime_bundle_schema": "assistant.runtime_bundle.v1"
  },
  "invocation_modes": [],
  "runtime_bundle": {},
  "runtime_ports": {},
  "extension_points": [],
  "context_contract": {},
  "knowledge_sources": [],
  "security": {},
  "validation_tools": [],
  "operator_tools": [],
  "portability": {},
  "docs": []
}
```

## Purpose

This file is a design note, not a live integration contract. Integrators
should use the [OpenAPI contract](../api/openapi.json) for wire-level API
details. The shape and capabilities below are proposals for a future discovery
endpoint only.

## Compatibility Rules

- Keep `schema_version`, `package`, `public_contract`, `invocation_modes`,
  `runtime_ports`, `extension_points`, `context_contract`, `knowledge_sources`,
  `security`, `portability`, and `docs` present in v1.
- `validation_tools` is additive in v1. When present, callers may treat it as a
  discovery list for advisory/read-only validators surfaced through
  `tool_results`.
- `operator_tools` is additive in v1. When present, callers may treat it as a
  discovery list for protected backend planning endpoints; it does not imply
  default CLI execution or secret-write permission.
- Add optional fields instead of renaming or removing existing fields.
- Callers may cache the manifest briefly, but should refresh it before running
  QA suites, experiments, migrations, or a new integration.
- Keep the capabilities document explicitly marked as planned until the
  endpoint and its schema are implemented. The OpenAPI file documents only
  routes that exist today.
- Frontend replacement and knowledge-base replacement must remain independent.
  A real enterprise frontend should call the same `/v1/*` APIs, and a real
  enterprise knowledge adapter should continue returning structured evidence
  through the same answer envelope.
- Model-provider replacement must remain independent. A new local model,
  private hosted service, cloud API, or proxy should be added behind the model
  gateway without changing public API
  callers.
- Runtime bundle replacement is additive and slot-scoped. A model, knowledge,
  tool, handoff, event, or run-store battery can change only behind its runtime
  slot. It must preserve the implemented `/v1/assistant/*` routes,
  orchestrator behavior, identity policy, and `assistant.response.v1`.

## Safety

The manifest is intentionally non-secret. It may say that a remote model adapter
is active, but it must never include API keys, bearer tokens, cookies, session
tokens, private prompt material, raw customer records, or temporary access tokens.

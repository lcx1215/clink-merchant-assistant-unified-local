# Capabilities Contract

This document describes a proposed high-level capabilities manifest. The
package does not currently implement a capabilities endpoint. Use `/openapi.json`
for the API contract and the versioned `/v1/assistant/*` routes for invocation.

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
    "openapi_url": "/openapi.json",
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

Use this endpoint before integrating a new TypeScript, Java, Python, QA,
workflow, experiment, or internal-agent caller. A caller should be able to
discover:

- whether it should use synchronous query or tracked runs;
- whether page-aware context cards are available;
- which stable endpoints and OpenAPI contract define the wire shape;
- which runtime adapters are currently active;
- where model, knowledge, tools, handoff, events, runs, and future internal
  agents can be replaced without changing the public API;
- whether a future enterprise frontend or enterprise knowledge base can connect
  through the same contract without depending on the local UI or local JSON
  knowledge layout;
- which model gateway and provider-adapter boundary is active, without tying
  callers to CC Switch, OpenAI, Anthropic, a local enterprise model, or any
  provider-specific request/response shape;
- which context fields are allowed and which data must never be sent;
- whether `assistant.context_audit.v1` is available for context quality,
  provenance, and redaction debugging;
- whether optional read-only validation and context tools are active;
- whether protected support operator planning is active, and which CLI/secret
  actions can be planned without default runtime execution;
- which files and scripts keep the package movable.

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
- Callers must still use `/openapi.json` for request and response schemas.
  Capabilities explain the architecture; OpenAPI defines the exact wire
  contract.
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
  slot. It must preserve `/v1/assistant/*`, `/v1/agent/*`, `/openapi.json`,
  orchestrator behavior, identity policy, and `assistant.response.v1`.

## Safety

The manifest is intentionally non-secret. It may say that a remote model adapter
is active, but it must never include API keys, bearer tokens, cookies, session
tokens, private prompt material, raw customer records, or temporary access tokens.

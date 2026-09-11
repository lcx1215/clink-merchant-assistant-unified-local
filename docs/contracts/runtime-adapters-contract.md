# Runtime Adapters Contract

This package is a local engineering MVP for a customer-support Agent. Its public
contract is HTTP JSON plus OpenAPI. TypeScript, Java, Python, QA automation,
workflow systems, experiments, and future internal agents should call the HTTP
endpoints instead of importing Node.js modules.

## Runtime Manifest

Canonical endpoint:

```text
GET /v1/assistant/runtime
```

The response is safe to expose to callers because it contains adapter
descriptors, not functions, secrets, credentials, or live customer data.
It also includes `assistant.runtime_bundle.v1`, the package-level battery-pack
descriptor for coordinated model, knowledge, tool, handoff, event, and run-store
replacement.

Capability discovery endpoint:

```text
GET /v1/assistant/capabilities
GET /v1/agent/capabilities
```

Use runtime when a caller needs the current adapter descriptors. Use
capabilities when a caller needs the larger open skeleton: invocation modes,
extension points, knowledge-source plan, safe context contract, security
boundary, portability, and related docs.

```json
{
  "schema_version": "assistant.runtime.v1",
  "runtime": {
    "model": {
      "kind": "model_gateway",
      "name": "model-gateway",
      "version": "gateway.v1",
      "capabilities": ["provider-routing", "structured-output-contract", "local-fallback"]
    }
  },
  "contract": {
    "public_api": "HTTP JSON + OpenAPI",
    "adapter_boundary": "package-local runtime ports",
    "live_external_systems": false,
    "model_gateway": {
      "schema_version": "model.gateway.v1",
      "provider": "local-knowledge-model",
      "structured_output": true
    },
    "model_provider_slot": {
      "schema_version": "model.provider_slot.v1",
      "slot": "model_provider",
      "provider": "local-knowledge",
      "adapter": "local-knowledge-model",
      "status": "ready"
    }
  }
}
```

## Ports

| Port | Method | Default adapter | Future replacements |
| --- | --- | --- | --- |
| `model` | `generateAnswer(query, context)` | Model Gateway v1 wrapping the bundled-knowledge adapter, local fallback rules, OpenAI-compatible, or Anthropic-compatible provider adapters | remote LLM API, private model service, local enterprise model runtime, deployed company model service, relay/proxy |
| `knowledge` | `retrieve(input)` | local JSON keyword search over package support knowledge, optional SQLite `qa_records`, official Clink docs/OpenAPI summaries, owned `clink-integ-skills` guidance, and payment-skill guidance | docs crawler, URL index, vector DB, RAG service |
| `tools` | `loadBillingContext(input)`, `validateClinkSupportInput(input)` | local fixture billing data plus advisory Clink integration validation | payment, invoice, subscription, refund, risk, settlement APIs, validation services |
| `operator` | `planClinkOperatorAction(input)`, `executeClinkOperatorAction(input)` | protected dry-run Clink CLI/secret command contracts; execution returns blocked by default | Clink CLI runner, platform Secret writer, deployment restart adapter, catalog import operator, sandbox smoke runner |
| `handoff` | `createSession(input)` | local fake human session | Feishu, WeCom, Zendesk, Intercom, Freshdesk, internal support console |
| `contextCards` | `select(input)` | visible page-context selector | product-specific selector service, experiment runner |
| `events` | `record(input)`, `list(input)` | DynamoDB runtime battery when `DYNAMODB_RUNTIME_TABLE` is set; otherwise in-memory or SQLite local battery | database, stream, warehouse, observability pipeline |
| `runs` | `create(input)`, `get(id)`, `execute(run, orchestrator)` | DynamoDB runtime battery when `DYNAMODB_RUNTIME_TABLE` is set; otherwise package-local JSONL or SQLite local battery | task queue, workflow engine, database-backed run store |

`userMemory` is reserved but not implemented in this delivery. The gateway does
not collect long-term user preference or behavior memory. If product later needs
that capability, it must be added as a separate DynamoDB-backed port keyed only
by backend-derived stable identity, after identity mapping, compliance/data
classification, retention, deletion, and product behavior are approved.

## Runtime Bundle Rules

`assistant.runtime_bundle.v1` is the package battery pack. It defines the
required slot methods, adapter descriptors, health, and invariants for replacing
one slot without changing public callers.

Battery swaps must preserve `/v1/assistant/*`, `/v1/agent/*`, `/openapi.json`,
the orchestrator entrypoint, and `assistant.response.v1`. Model and knowledge
adapters can change behind the bundle; auth, tenant scope, secrets, refunds,
chargebacks, production actions, and handoff policy remain deterministic backend
policy rather than model/RAG decisions.

QA, SQLite, and any future RAG work belong behind the `knowledge` slot and must
preserve the context boundary in
`docs/contracts/identity-scope-contract.md#context-boundary-contract`.
Tenant-sensitive retrieval must filter by backend-derived
`assistant.identity_scope.v1` before ranking, summarization, LLM prompt
assembly, support-card selection, or answer-template use. Knowledge adapters
should return structured cited records with module, intent, question variants,
answer template, citations, required context, safety flags, escalation policy,
freshness/version, and eval fixture ids.

Minimal structured QA record shape:

```json
{
  "schema_version": "assistant.qa_record.v1",
  "id": "qa_checkout_session_setup",
  "module": "checkout",
  "intent": "docs_qa",
  "question_variants": [
    "How do I create a checkout session?"
  ],
  "answer_template": "Use POST /checkout/session from the backend and keep Secret Keys server-side.",
  "citations": [
    {
      "id": "clink_checkout_session",
      "title": "Create Checkout Session",
      "url": "https://docs.clinkbill.com/api-reference/endpoint/create-checkout-session"
    }
  ],
  "required_context": [
    "page_context.product_area"
  ],
  "safety_flags": [
    "no_secret_collection"
  ],
  "escalation_policy": {
    "handoff_on": [
      "missing_backend_context"
    ]
  },
  "freshness": {
    "version": "2026-07-03"
  },
  "eval_fixture_ids": [
    "eval_checkout_session_docs"
  ],
  "identity_scope": {
    "schema_version": "assistant.identity_scope.v1",
    "tenant_id": "tnt_clinkpay",
      "merchant_id": "mch_example",
    "person_id": "person_ops",
    "scoped": true
  }
}
```

`identity_scope` is optional only for public or product-generic records. If it
is present, retrieval must apply the same read semantics as sessions, events,
runs, and tools before a record can become a snippet, citation, support card, or
model input.

## Business Tool Policy

Payment-specific facts must come from trusted knowledge or tool adapters, not
model memory. Default tools are read-only billing context and advisory Clink
integration validators. Refunds, subscription mutation, payment execution,
endpoint registration, CLI execution, platform Secret writes, and production
actions stay disabled until an explicit policy gate and audit trail are added.

`identity_scope`, `session`, and `assignment` are response-level backend
contracts rather than separate public ports. The gateway derives
`assistant.identity_scope.v1`; the orchestrator writes `assistant.session.v1`
and `assistant.assignment.v1` into every query response after the model answer
is assembled. This keeps the LLM focused on grounded answering while the backend
owns identity isolation, deterministic routing for queues, specialists, handoff
state, required evidence, blocked actions, events, and tracked-run persistence.

## Caller Rules

- Use `/v1/assistant/query` for synchronous UI calls.
- Use `/v1/assistant/context-cards` when the visible page region, scroll
  position, selected module, error state, safe merchant summary, or recent
  conversation state changes.
- Use `/v1/assistant/runs` plus `Idempotency-Key` for repeated callers,
  automation, QA, workflows, and retry-prone systems.
- Use `/v1/assistant/handoff` only after the UI or agent decides a human support
  session is needed.
- Branch on `mode`, `has_reliable_answer`, `needs_handoff`,
  `confidence_label`, `session`, `assignment`, `evidence`, `tool_results`, and
  `context_audit`; do not branch on natural language text in `reply`.
- Use `context_audit` for QA, experiments, and integration debugging. It reports
  safe field presence, context quality, retrieval fields, cited evidence, card
  ranking provenance, and redaction metadata. It is not customer-facing copy and
  it must not contain full visible page text, secrets, raw request bodies,
  cookies, API keys, or private customer records.

## Identity Scope And Tenant Isolation

Gateway authentication has two layers:

- flat tokens authenticate local verification callers;
- tenant-scoped tokens bind a credential to a tenant id;
- person-scoped tokens bind a credential to tenant, merchant/store, and backend
  login person.

Account-specific context should use scoped authentication. Configure local token
bindings in the backend environment:

```text
AGENT_GATEWAY_TOKEN_TENANTS=token_for_tnt_clinkpay:tnt_clinkpay,token_for_person:tnt_clinkpay:mch_example:person_ops
```

The server derives `identity_scope` and the backward-compatible `auth_context`
from the verified token and injects them into protected requests.
Client-supplied `auth_context`, `identity_scope`, `tenant_id`, `merchant_id`,
`person_id`, and `session_id` are not authorization boundaries. For scoped
identities, `assistant.session.v1.id` is generated by the backend and a caller
session id is retained only as `external_session_id`.

Long-term user memory is intentionally not part of this identity contract yet.
Current identity scope is used for request-time authorization, runtime records,
events, conversations, and idempotency checks only.

Events and tracked runs store the same identity scope and enforce readback with
the shared rule: person-scoped records require exact tenant, merchant, and
person match; tenant-only legacy records can be read by a matching full identity.
At the billing tool boundary, the resolved customer tenant must match the
credential tenant. Mismatch or missing tenant scope returns a `403`-class
`tenant_scope_*` error instead of silently producing an answer or handoff.

Detailed identity contract:

```text
docs/contracts/identity-scope-contract.md
```

That contract also owns the context boundary for frontend page context,
SQLite/database-backed knowledge, RAG/vector retrieval, QA fixtures, and LLM
provider input. Runtime adapters may replace storage or model providers, but
they must not move tenant authorization into prompt text, retrieved documents,
or caller-supplied page context.

## Clink Integration Validation

The default tools port includes read-only validation derived from
`clink-integ-skills`:

```text
runtime.tools.validateClinkSupportInput(input)
```

Public callers do not import that function. They pass safe metadata through
`/v1/assistant/query`:

```json
{
  "message": "Webhook 设计这样可以吗？",
  "metadata": {
    "webhook_design": "public HTTPS endpoint, raw body HMAC, idempotency..."
  }
}
```

The response may include:

- `clink.webhookDesignValidator`
- `clink.paymentHandoffContractValidator`

These tool results are advisory reports. They never call Clink APIs, execute
`clink-integ-cli`, create checkout sessions, register webhook endpoints, write
secrets, refund payments, or approve production go-live. Real Secret Keys,
webhook signing keys, cookies, tokens, private customer data, and raw webhook
bodies must not be sent in the request. Validator checks are exposed in
`/v1/assistant/capabilities` under `validation_tools`.

## Clink Knowledge Sources

The default knowledge port reads four owned package-local JSON sources:

- `knowledge/payments-support.json` for local support and fixture guidance;
- `knowledge/clink-official-docs.json` generated from public official Clink
  docs, the docs index, and the public OpenAPI spec;
- `knowledge/clink-integ-skills.json` generated from public
  `clinkbillcom/clink-integ-skills` instructions, references, and templates.
- `knowledge/clink-payment-skills.json` generated from public payment-skill
  instructions, references, and templates.

Current owner work uses these package-local JSON sources, optional SQLite
`qa_records` for `assistant.qa_record.v1`, and targeted retrieval/context evals.
Vector indexes and external RAG services are not part of the current phase even
though the adapter boundary can support a future replacement.

The skill-derived knowledge is advisory context for guidance, validation, and
operator planning. It is not a runtime dependency on the external repo and does
not grant permission to execute `clink-integ-cli`, write secrets, register
webhook endpoints, import catalogs, create payments, or issue refunds.

The official Clink docs adapter is seed-root based, not page-by-page. A seed URL
under `https://docs.clinkbill.com` is normalized to the docs root; ingestion
then reads the public `llms.txt`, `llms-full.txt`, OpenAPI JSON, and prioritized
seed markdown pages. The model provider input includes a knowledge-source
summary and an `assistant.assignment_hint.v1`, but final routing remains a
backend assignment decision in the public response envelope.

## Clink Operator Planning

The default runtime includes a backend-only operator port:

```text
runtime.operator.planClinkOperatorAction(input)
runtime.operator.executeClinkOperatorAction(input)
```

Public callers use the protected HTTP plan endpoint instead of importing Node
functions:

```text
POST /v1/assistant/operator/plan
```

This endpoint returns `clink.operator.plan.v1`: dry-run command contracts,
blockers, warnings, sanitized input, and a secret boundary. It may name
environment variable references such as `env:CLINK_SECRET_KEY` and
`env:CLINK_WEBHOOK_SIGNING_KEY`, but it must not carry raw secret values,
Dashboard tokens, cookies, OTPs, private customer data, or raw webhook bodies.

The plan contract follows `clink-integ-skills` CLI guidance:

- use the bundled offline `vendor/clink-integ-cli/clink-integ-cli` through
  `CLINK_INTEG_CLI`;
- confirm the selected request-domain environment before API-writing actions;
- default to sandbox and block production plans until the production validation
  gate has passed elsewhere;
- configure Secret Key auth from backend env or a secret manager, not chat;
- create or rotate webhook signing keys via
  `clink webhook endpoint ensure --save-secret`, then sync
  `CLINK_WEBHOOK_SIGNING_KEY` and restart or redeploy;
- validate and plan catalog imports before any import mutation;
- distinguish CLI health, signed simulated webhook checks, sandbox smoke tests,
  real sandbox checkout creation, and real sandbox payment completion.

`executeClinkOperatorAction` is present only as the backend adapter seam. In the
default package runtime it returns blocked for non-dry-run execution and does
not spawn child processes, register endpoints, import catalogs, write env files,
write platform Secrets, restart services, or print secrets.

## Remote Model Configuration

Remote model mode is backend-only. The frontend never receives the model API
key, provider request body, provider SDK object, or provider-specific error
shape.

The stable model boundary is:

```text
Assistant API -> orchestrator -> Model Gateway v1 -> provider adapter -> model endpoint
```

CC Switch is only one possible local proxy for the current
`anthropic-compatible` provider. It is not the architecture center. Future local
enterprise models, private deployed model services, company model gateways,
cloud model APIs, or relay/proxy services should be added as provider adapters
behind Model Gateway v1.

Model Gateway v1 owns:

- provider routing;
- structured output contract enforcement;
- local fallback;
- model-call concurrency and queue limits;
- provider descriptor publication through `/v1/assistant/runtime`.

The replaceable model boundary is the `model_provider_slot`. A future local
enterprise model, private deployment, company gateway, cloud API, or relay
should be added by implementing a provider adapter and registering its metadata.
Frontend callers, knowledge adapters, tools, orchestrator contracts, and public
answer envelopes should not change for a provider swap.

```text
AGENT_MODEL_PROVIDER=openai-compatible
LLM_BASE_URL=https://<company-private-model-gateway>
LLM_API_STYLE=responses
LLM_MODEL=<company-approved-model-name>
LLM_API_KEY=<backend environment only>
LLM_TIMEOUT_MS=15000
LLM_MAX_OUTPUT_TOKENS=700
```

Formal production should use the company private/self-hosted model gateway.
Public, vendor, or relay endpoints require company compliance approval before
customer-sensitive traffic is sent. The runtime has no hardcoded remote base
URL; missing `LLM_BASE_URL` is a fail-closed configuration state that falls
back to local deterministic answers.

The OpenAI-compatible adapter supports `responses` and `chat_completions`.
For relay compatibility, `responses` mode can retry safe request-body variants
before falling back to local deterministic answers.
Responses mode calls:

```text
POST {LLM_BASE_URL}/responses
```

Chat Completions mode calls:

```text
POST {LLM_BASE_URL}/chat/completions
```

The adapter sends safe page context, local knowledge snippets, read-only billing
summary, local intent, and local handoff policy to the model. It does not send
API keys, cookies, OTPs, full card numbers, private keys, raw hidden app state,
or unrestricted customer records.

Model providers are expected to return `model.answer.v1` JSON when structured
output is enabled. The backend validates that JSON and maps it into the public
`assistant.response.v1` envelope. If the provider returns plain text or malformed
JSON while structured output is required, the backend does not promote that
text into a reliable customer answer. It returns a stable low-confidence
handoff/retry answer and records `model.structuredOutput=invalid`. Plain-text
model output is only allowed when structured output is explicitly disabled.

The adapter logs sanitized metadata only:

```text
llm_request request_id=... provider=openai-compatible api_style=responses model=<company-approved-model-name> status=ok latency_ms=1234 fallback=false
```

Fallback to the local deterministic model is required when the remote key is
missing, the request has no grounding evidence, the request times out, the
provider returns an error, or the response is empty.

Model Gateway queue overflow and queue timeout are explicit backpressure
signals, not local-answer fallbacks. They should surface as retryable gateway
errors so QA, automation, and future workflow callers can handle load clearly.

## CC Switch / Anthropic-Compatible Configuration

When CC Switch is available on the local machine, the package can use it as a
local proxy to a remote Claude-compatible model:

```text
AGENT_MODEL_PROVIDER=anthropic-compatible
ANTHROPIC_BASE_URL=http://127.0.0.1:15721
ANTHROPIC_MODEL=claude-opus-4-8
ANTHROPIC_VERSION=2023-06-01
```

The adapter calls:

```text
POST {ANTHROPIC_BASE_URL}/v1/messages
```

This keeps the Agent package independent from CC Switch internals: the package
only depends on the Anthropic Messages HTTP contract and still falls back
locally if the proxy returns an error or empty response.

## Async and Limit Boundary

Short UI calls use `POST /v1/assistant/query`. Repeated, retry-prone, QA,
workflow, or internal-agent calls should use `POST /v1/assistant/runs`.

Tracked runs can request local async execution with:

```json
{
  "execution_mode": "queued"
}
```

The local MVP uses an in-memory run queue with concurrency and queue limits.
Production can replace it with Redis, a database queue, a workflow engine, or a
worker pool while preserving run ids, statuses, result shape, and idempotency
keys.

## Safety Boundary

Page context must be safe and minimal. Do not send secrets, bearer tokens,
cookies, OTPs, passwords, private keys, raw hidden app state, full card numbers,
or unrestricted customer records. Send visible text, safe metadata, route
identity, selected module, scroll state, entity type, and non-sensitive entity
references only.

Identity scope is macro context and authorization metadata. Page context,
conversation summary, retrieved snippets, context cards, context audit, and
LLM context guarantee are micro context for answer quality. Do not use micro
context to grant access, and do not move raw identity ids into the LLM prompt
when a safe boundary summary is sufficient.

The current default adapters are local verification adapters. Replacing them with live
systems must preserve the same HTTP response contracts and must add real tenant,
auth, permission, observability, data retention, and audit controls before
processing production support traffic.

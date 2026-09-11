# ClinkBill Ask Assistant Contract

This contract follows the product flow in
`docs/flow-clinkbill-assistant.md`.

## Bootstrap

Canonical:

`GET /v1/assistant/bootstrap`

Legacy-compatible:

`GET /assistant/bootstrap`

Returns quick questions and required safe page context fields.

## Runtime Adapters

Canonical:

`GET /v1/assistant/runtime`

Returns the current model, knowledge, tool, operator, handoff, context-card,
event, and run-store adapter descriptors. This endpoint is for Java,
TypeScript, Python, QA automation, workflow systems, experiments, and future
internal agents that need to understand the current runtime boundary without
importing Node internals.

## Capabilities

Canonical:

`GET /v1/assistant/capabilities`

Internal-agent compatible:

`GET /v1/agent/capabilities`

Returns the package's open skeleton: invocation modes, runtime ports, extension
points, context contract, knowledge-source plan, security boundary, portability
rules, and related docs. This is the first endpoint a new integration can read
before generating a client from `/openapi.json`.

When `AGENT_MODEL_PROVIDER=openai-compatible`, the `model` descriptor reports
the remote model adapter and the contract reports the selected model/provider
metadata without exposing `LLM_API_KEY`.

Details: `docs/contracts/runtime-adapters-contract.md`.

## Query

Canonical:

`POST /v1/assistant/query`

Legacy-compatible:

`POST /assistant/query`

```json
{
  "user": {
    "id": "optional",
    "email": "customer@example.com"
  },
  "page_context": {
    "url": "/admin/customers/cus_123",
    "title": "Customer billing detail",
    "product_area": "billing",
    "entity_type": "customer",
    "entity_id": "cus_123",
    "visible_text": "Pro Monthly renewal, latest invoice issued",
    "safe_metadata": {}
  },
  "message": "请解释这笔扣款",
  "quick_question": "",
  "request_human": false
}
```

The gateway injects backend-derived `assistant.identity_scope.v1` into protected
requests after verifying the gateway token. Callers should not supply or trust
their own `auth_context`, `identity_scope`, `tenant_id`, `merchant_id`,
`person_id`, or authorization fields. See
`docs/contracts/identity-scope-contract.md`.

Merchant-console production frontends should not call `/v1/assistant/query`
directly. They should call same-origin `/agent-api/v1/assistant/query`; the
B-end backend or edge gateway signs the backend-derived identity before
forwarding to the assistant gateway. See
`docs/contracts/agent-api-bff-contract.md`.

Frontend `page_context`, context cards, retrieved knowledge, QA fixtures,
SQLite/RAG stores, and LLM prompt context must remain separate from identity
scope. They may improve answer quality after backend authorization, but they
must not mint, override, or grant tenant access. The context boundary rules for
future frontend, retrieval, and model integrations are defined in
`docs/contracts/identity-scope-contract.md#context-boundary-contract`.

## Reliable Answer

```json
{
  "mode": "answer",
  "product": "ClinkBill",
  "knowledge_base": "ClinkBill",
  "session": {
    "schema_version": "assistant.session.v1",
    "id": "asst_d1e7d7f9e2a1c4b8",
    "status": "active",
    "source": "identity_scope",
    "conversation_id": "conv_123",
    "external_session_id": "browser_supplied_session",
    "tenant_id": "tnt_clinkpay",
    "merchant_id": "mch_example",
    "person_id": "person_ops",
    "identity_scope": {
      "schema_version": "assistant.identity_scope.v1",
      "tenant_id": "tnt_clinkpay",
      "merchant_id": "mch_example",
      "person_id": "person_ops",
      "scoped": true,
      "source": "token_scope_binding",
      "roles": [],
      "scopes": []
    },
    "handoff_session_id": null
  },
  "assignment": {
    "schema_version": "assistant.assignment.v1",
    "status": "assigned",
    "task_type": "documentation_qa",
    "route": "documentation",
    "owner": {
      "type": "agent_queue",
      "queue": "clinkbill-documentation-support",
      "agent": "customer-support/documentation-specialist"
    },
    "handoff_recommended": false,
    "required_evidence": [
      "official Clink docs citations"
    ],
    "blocked_actions": [
      "Do not request, reveal, log, export, or store secrets."
    ]
  },
  "reply": "Customer-facing or operator-facing answer.",
  "confidence": 0.84,
  "confidence_label": "medium",
  "has_reliable_answer": true,
  "evidence": [
    {
      "source": "knowledge/payments-support.json",
      "id": "invoice",
      "title": "Invoices and receipts",
      "url": "/docs/billing/invoices"
    }
  ],
  "actions": [
    {
      "type": "open_url",
      "label": "Invoices and receipts",
      "url": "/docs/billing/invoices"
    }
  ],
  "tool_results": [
    {
      "tool": "clink.webhookDesignValidator",
      "status": "warning",
      "valid": false,
      "missing_controls": [
        {
          "id": "raw_body_hmac",
          "label": "Raw body HMAC SHA-256 verification"
        }
      ],
      "present_controls": [],
      "warnings": [],
      "source": "clink-integ-skills:validation-workflow+webhook-handler-checklist"
    }
  ],
  "context_audit": {
    "schema_version": "assistant.context_audit.v1",
    "quality": {
      "score": 0.9,
      "label": "rich",
      "missing_fields": []
    },
    "provenance": {
      "retrieval_query_fields": [
        "message",
        "page_context.title",
        "page_context.product_area",
        "page_context.visible_text"
      ],
      "knowledge": []
    },
    "redaction": {
      "visible_text_echoed": false
    }
  }
}
```

`identity_scope`, `session`, and `assignment` are backend-owned. For scoped
identities, a caller-supplied session id is only an external label; the backend
generates the assistant session id from tenant, merchant, person, conversation,
caller, and page anchors. The model can see a routing hint and a safe identity
boundary summary in its provider input, but it does not decide identity,
session, authorization, or final task owner. Callers can use
`assignment.route`, `assignment.owner`, `assignment.priority`,
`assignment.required_evidence`, and `assignment.blocked_actions` for workbench,
queue, QA, and automation behavior without parsing natural language.

`context_audit` is a backend-owned QA/debug envelope. It reports context quality,
which safe fields were present, which fields informed retrieval, which evidence
was cited, card-ranking provenance when available, and whether metadata was
redacted. It must not echo full `page_context.visible_text`, secrets, raw request
bodies, cookies, API keys, or private customer records.

## Low Confidence

```json
{
  "mode": "handoff_suggested",
  "has_reliable_answer": false,
  "needs_handoff": true,
  "handoff": {
    "available": true,
    "reason": "low_confidence"
  }
}
```

## Direct Human Request

Browser/public callers request a human handoff through:

`POST /v1/assistant/query` with `request_human=true`.

Backend/operator callers may also use:

`POST /v1/assistant/handoff`

Returns:

```json
{
  "ok": true,
  "handoff": {
    "available": true,
    "session": {
      "id": "local-...",
      "status": "submitted",
      "queue": "clinkbill-support",
      "safety_summary": {}
    }
  }
}
```

## Clink Operator Plan

Canonical:

`POST /v1/assistant/operator/plan`

Protected by the same gateway token headers as query, runs, handoff, events,
and context cards.

This endpoint is for backend operators, QA, workflows, and internal agents that
need a Clink CLI/secret workflow plan without executing commands. It returns
`clink.operator.plan.v1` with dry-run command contracts, blockers, warnings,
sanitized input, and a secret boundary.

```json
{
  "action": "webhook.endpoint.ensure",
  "environment": "sandbox",
  "public_webhook_url": "https://merchant.example.com/api/clink/webhook",
  "sync_env_file": ".env.local"
}
```

The response may name environment variable references such as
`env:CLINK_SECRET_KEY` and `env:CLINK_WEBHOOK_SIGNING_KEY`, but it must not
carry raw Secret Keys, webhook signing keys, Dashboard tokens, cookies, OTPs,
private customer data, or raw webhook bodies. The default runtime does not
spawn `clink-integ-cli`, register endpoints, import catalogs, write env files,
write platform Secrets, restart services, or run smoke tests.

## Support Inbox

Canonical:

`POST /v1/inbox/messages`

The support-inbox adapter verifies HMAC over the exact raw request body before
JSON parsing. Accepted signature headers are `x-support-inbox-signature`,
`x-hub-signature-256`, and `x-signature`. Stable public failure codes are
`missing_signature`, `signature_mismatch`, and
`signature_secret_not_configured`. The local package returns the normalized
Assistant answer in the HTTP response and does not post back to an external
support system.

## Events

Canonical:

```text
POST /v1/assistant/events
GET /v1/assistant/events?session_id=...&event_type=...&limit=50
```

Events are for UI interactions, QA, experiments, and future internal-agent
orchestration. They are not business-audit records. The default local adapter is
an in-memory FIFO capped at 500 events. When `RUNTIME_SQLITE_PATH` is set, the
same public endpoint uses the package-local SQLite runtime battery instead.
Future adapters may use another database, queue, warehouse, or observability
pipeline behind the same contract. Event routes use backend-derived
`assistant.identity_scope.v1` for read isolation, and request body
`identity_scope` is data only. Events must carry safe summaries only, never
secrets, tokens, raw webhook bodies, hidden application data, or private
customer records.

Events are an internal/operational surface. Browser cookie auth, public preview
tokens, and `/agent-api` browser projection callers must not read or write this
endpoint; use backend header/bearer authentication.

## Machine-Readable Contract

Use this for Java, TypeScript, Python, QA automation, workflow systems, experiments, and future internal agents:

```text
GET /openapi.json
config/openapi/assistant.v1.openapi.json
```

Compatibility rules:

- `/v1/assistant/*` is the stable product API.
- `/assistant/*` remains as a local legacy alias.
- Response fields are additive within `v1`.
- Callers should branch on `mode`, `has_reliable_answer`, `needs_handoff`,
  `identity_scope`, `session`, and `assignment`.
- Callers may also branch on structured `tool_results` entries such as
  `clink.webhookDesignValidator` and
  `clink.paymentHandoffContractValidator`; do not parse natural-language
  validation text from `reply`.
- Do not branch on natural-language text in `reply`.

## Knowledge URL Intake

For Clink docs, callers do not need to submit every child URL. A seed URL such
as `https://docs.clinkbill.com/api-reference/SDK` is normalized to the public
docs root `https://docs.clinkbill.com`. The package ingestion step then reads:

- `https://docs.clinkbill.com/llms.txt`
- `https://docs.clinkbill.com/llms-full.txt`
- `https://docs.clinkbill.com/api-reference/openapi.json`
- Markdown snapshots for the seed pages that need extra priority, such as the
  root docs page, TypeScript SDK, JavaScript SDK, and Clink CLI.

The generated `knowledge/clink-official-docs.json` is package-local and travels
with exports. At runtime, retrieval can cite the official docs bundle together
with local support guidance and `clink-integ-skills` guidance. This is still a
local JSON knowledge adapter, not a production crawler or vector RAG service.

## Tracked Runs for Repeated Callers

For Java services, Python jobs, QA automation, workflow systems, experiments, and retry-prone systems:

```text
POST /v1/assistant/runs
GET /v1/assistant/runs/{run_id}
```

Use `Idempotency-Key` or `idempotency_key` so repeated calls return the same run instead of creating duplicate work.

Protected work endpoints require either:

```text
Authorization: Bearer <token>
X-Agent-Gateway-Token: <token>
```

Browser cookie auth, public preview tokens, and `/agent-api` browser projection
callers are not accepted for tracked runs, handoff creation, events, or
operator planning. These surfaces can contain internal routing, audit,
confidence, assignment, tool, or safety fields and must remain backend-only.

The local verification token is a placeholder for portable review. Hosted or shared
deployments should issue a scoped session or service token through the caller's
real identity layer.

For local movable verification, token binding is additive:

```text
AGENT_GATEWAY_TOKEN_TENANTS=token_for_tenant:tnt_clinkpay,token_for_person:tnt_clinkpay:mch_example:person_ops
```

Future identity providers should preserve `assistant.identity_scope.v1` even if
the token format changes.

Run state is package-local JSONL by default at `.run/assistant-runs.jsonl`. When
`RUNTIME_SQLITE_PATH` is set, runs, idempotency, and events share the
package-local SQLite runtime battery without changing the public HTTP contract.
This keeps the skeleton movable while allowing future queue, database,
workflow, or remote-model adapters to preserve the same API shape.

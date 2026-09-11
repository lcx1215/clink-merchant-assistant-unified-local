# Context Demand Complexity Assessment

Date: 2026-07-02

This assessment scopes the customer-support agent's context needs for the
current demo phase. It explicitly excludes database-backed RAG, vector indexes,
and external RAG services until that scope is reopened.

## Current Position

The package already has the right lightweight context spine:

- the merchant console emits safe page context through `currentPageContext()`;
- safe metadata includes `context_profile`, `topic_hint`, `workflow_step`,
  `primary_object`, and `context_density`;
- `/v1/assistant/context-cards` ranks page-aware cards from visible context;
- `/v1/assistant/query` retrieves from three package-local JSON sources:
  support knowledge, official Clink docs/OpenAPI summaries, and owned
  `clink-integ-skills` guidance;
- every answer includes `assistant.context_audit.v1` for context quality,
  missing fields, retrieval provenance, citations, assignment provenance, and
  redaction metadata;
- protected requests now carry backend-derived `assistant.identity_scope.v1`
  for the high-level `tenant -> merchant -> person -> session` skeleton; scoped
  sessions, events, and tracked-run reads use that macro boundary instead of
  trusting caller-provided session ids;
- remote model calls include `assistant.llm_context_guarantee.v1`, a provider
  input contract that tells the LLM which safe context fields, citation IDs,
  assignment hints, safe identity-boundary summary, backend-owned envelopes,
  redaction rules, and non-RAG / non-execution boundaries apply to this request;
- answer-shape tests already require explicit API docs questions to route to
  `docs_qa` with official Clink evidence instead of generic support fallback.

This is enough for a live demo and for sending the package to another developer
as a movable agent. The remaining work is coverage and verification depth, not
a storage architecture migration.

## Complexity Levels

| Level | Scope | Complexity | Why |
| --- | --- | --- | --- |
| 0 | Existing context spine | Done | The adapter boundary, local JSON knowledge, context cards, context audit, docs ingestion, and live model path are already wired. |
| 1 | More answer-shape evals | Low | Add narrow tests for refund, payout, agent payment session, and go-live boundary questions. Mostly test fixtures plus intent/retrieval tuning. |
| 2 | Reusable context eval runner | Medium | Extract repeated context-quality and answer-shape cases into a runner that can report pass/fail by scenario without relying only on Node test files. |
| 3 | Frontend context maintainability | Medium | The merchant console prototype is large. Splitting page modules and context emitters would reduce future context drift, but it is not required before the current demo. |
| 3a | LLM context guarantee | Done | Remote provider input now carries `assistant.llm_context_guarantee.v1` so the LLM prompt is aligned with agent-selected safe context, citations, assignment hints, safe identity-boundary summary, context audit quality, forbidden fields, and backend-owned envelopes. |
| 3b | Identity scope skeleton | Done | `assistant.identity_scope.v1` binds protected requests and scoped assistant sessions to tenant, merchant/store, and backend login person. This is macro isolation context, not prompt memory or RAG. |
| 4 | Arbitrary external document ingestion | Medium-high | Ingesting any non-Clink URL needs redaction, source trust labeling, freshness metadata, and prompt-injection handling. Clink docs are simpler because the script normalizes public Clink seeds to a known docs bundle. |
| 5 | Real operator execution context | High | Non-dry-run CLI execution, endpoint registration, secret writes, catalog import, restarts, and smoke payments require explicit policy gates, audit logs, and production/sandbox separation. |
| 6 | Full customer-support platform context | High | Multi-channel intake, seat workbench, persistent workflow engine, ticket SLA state, and service-level verification are platform capabilities, not needed for the current context demo. |
| 7 | Database/vector RAG service | Out of current scope | The current phase intentionally stays on package-local JSON snapshots and evals. This may become useful later, but it is not needed to prove the demo's context behavior. |

## Recommended Near-Term Work

1. Add answer-shape evals for refund, payout, agent payment session, and go-live
   boundary cases. Initial coverage was implemented on 2026-07-02 for
   `refundMerchantOrderId`, Payout timing/bank-account setup,
   `POST /order/payment-session`, and go-live/Webhook-secret boundary wording.
2. Add a small context-quality eval runner only when the scenario matrix grows
   beyond the existing test files. Implemented on 2026-07-02 as
   `scripts/eval-context-quality.mjs` with package-local scenarios in
   `verification/context-scenarios.json`. It now emits
   `assistant.context_eval_coverage.v1` and covers all current query intents,
   assignment routes, context-card rules, query/card audit sources, and the
   `missing`, `thin`, `usable`, and `rich` context-quality labels.
3. Keep using the current Clink docs ingestion path:
   `scripts/ingest-clink-docs.mjs --seed-url <clink-docs-url>`.
4. Keep all knowledge as package-local JSON snapshots for now.
5. Keep `POST /v1/assistant/operator/plan` as dry-run planning until a real
   operator policy gate is designed and tested.

## Architecture Boundary

```mermaid
flowchart LR
  UI["Merchant console page"] --> Ctx["safe page_context"]
  Ctx --> Cards["contextCards adapter"]
  Ctx --> Query["/v1/assistant/query"]
  Query --> Knowledge["local JSON knowledge adapter"]
  Knowledge --> K1["payments-support.json"]
  Knowledge --> K2["clink-official-docs.json"]
  Knowledge --> K3["clink-integ-skills.json"]
  Query --> Model["Model Gateway"]
  Model --> Provider["anthropic-compatible / other provider"]
  Query --> Guarantee["assistant.llm_context_guarantee.v1"]
  Guarantee --> Model
  Query --> Audit["assistant.context_audit.v1"]
  Query --> Identity["assistant.identity_scope.v1"]
  Query --> Assignment["assistant.assignment.v1"]
  Query --> Answer["grounded answer + citations"]
  Identity --> Session["assistant.session.v1"]
  Session --> Answer

  DB["database/vector RAG service"] -. "future replacement only" .-> Knowledge
```

## Stop Line

Do not implement database-backed RAG, vector indexes, or an external RAG service
in this phase. The current success criterion is that the live agent can use
safe page context plus the two Clink knowledge sources to produce grounded,
auditable answers with citations and deterministic assignment metadata, and
that deterministic context evals can show there is no current scenario-coverage
gap inside the package's present assistant-query and context-card behavior
boundary. Remote LLM calls must also receive the backend-built
`assistant.llm_context_guarantee.v1` contract so LLM context stays coordinated
with the agent context instead of inventing, expanding, or persisting context
on its own.

`assistant.identity_scope.v1` sits above that micro context. It is the
backend-owned isolation skeleton for tenant, merchant/store, person, session,
events, and tracked runs; it should not be replaced by prompt instructions or
page metadata.

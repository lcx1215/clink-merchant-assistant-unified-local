# Assistant API Contract

The package exposes a product-neutral support API. Host applications provide a
model, knowledge, and any optional trusted identity or business-data adapters.

## Endpoints

- `POST /v1/assistant/query` — one synchronous answer.
- `POST /v1/assistant/query-stream` — the same answer over server-sent events.
- `POST /v1/assistant/context-cards` — optional safe prompts for the current
  page.
- `GET /v1/assistant/conversations` and
  `GET /v1/assistant/conversations/{id}` — authenticated, scope-filtered history.
- `GET /health`, `GET /readyz` — process and readiness checks.

## Query

```json
{
  "caller": "sample-web-app",
  "message": "How do I update my profile?",
  "page_context": {
    "title": "Profile settings",
    "product_area": "profile",
    "visible_text": "Manage profile information and contact preferences."
  }
}
```

The gateway sanitizes page context and resolves identity from the authenticated
server-side caller. Browser-supplied `tenant_id`, `account_id`, `user_id`, or
`identity_scope` values are never authorization evidence. See
`identity-scope-contract.md` for the `assistant.identity_scope.v2` boundary.

## Answer envelope

```json
{
  "schema_version": "assistant.response.v1",
  "mode": "answer",
  "product": "Customer Support",
  "reply": "Use the profile settings provided by your service.",
  "needs_handoff": false,
  "evidence": [],
  "actions": [],
  "session": { "schema_version": "assistant.session.v1" }
}
```

Answers are grounded in configured knowledge and safe request context. The
backend validates citations and owns access, escalation, and action boundaries.
The model drafts customer-facing text; it does not execute changes or verify
private account state without an authorized host adapter.

## Identity and storage

Protected history reads require a complete backend-resolved tenant/account/user
scope. Do not pass browser claims as identity. The default local runtime stores
conversation state in process memory; a restart clears it. Durable storage and
business-data access are optional deployment adapters.

The DynamoDB conversation list uses a storage-level turn cursor and reads only
enough indexed turns to fill the requested page (plus a lookahead), with a
10,000-turn scan ceiling for unusually long histories or selective filters.
If the ceiling is reached before the page is complete, the gateway fails closed
with a service-unavailable response. DynamoDB reports `total_available: null`;
`has_more` and `next_cursor` are authoritative. Existing turn histories receive
lightweight per-conversation pagination markers as they are read.
Conversation-insight queries share the same bounded read budget and also fail
closed when the history exceeds it.
This nullable total and versioned cursor are part of
`assistant.conversations.list.v2`; clients holding a v1 cursor should restart
from the first page after upgrading.

## Compatibility

`/v1/*` is the supported API surface. Request bodies are JSON. Treat reply text
as display content, not control flow; branch on structured fields such as
`mode`, `needs_handoff`, and `evidence`. Extend response fields additively when
preserving the same schema version.

# Clink Assistant Implementation Notes

Start from `docs/customer-support-agent-integration-protocol.zh-CN.md`.
That Chinese document is the entry protocol for the real B-end frontend and
backend integration. This file is only a compact implementation reference for
the current `apps/web-antd` patch and the portable BFF artifacts in this
package.

## Current Frontend Files

- `apps/web-antd/src/layouts/basic.vue` mounts the logged-in assistant.
- `apps/web-antd/src/layouts/auth.vue` intentionally does not mount the
  assistant because production `/agent-api` requires an authenticated dashboard
  session.
- `apps/web-antd/src/components/assistant-support/` owns the drawer UI, chat
  state, duplicate-submit guard, suggested cards, and safe page-context
  collection.
- `apps/web-antd/src/api/assistant-support.ts` calls the assistant HTTP
  contract through the existing `requestClient` with response transform disabled
  for this versioned assistant API.

The browser-side implementation is intentionally thin. It calls same-origin
`/agent-api`, renders public fields, and never owns tenant/merchant/person
identity or trusted backend headers.

## Same-Origin Routes

Browser-facing routes:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

Production must provide these routes from the B-end backend or a
session-aware gateway. Static nginx alone can serve the frontend bundle, but it
cannot safely authenticate the merchant-console session or derive identity.

## Production Trusted Identity Contract

The frontend stays unchanged: it calls same-origin `/agent-api`. The B-end
backend or edge gateway owns the proxy route and forwards the request to the
assistant gateway with backend-derived identity headers.

Allowed backend-to-backend assistant gateway targets:

```text
POST <company internal Agent gateway service>/agent-api/v1/assistant/query
POST <company internal Agent gateway service>/agent-api/v1/assistant/query-stream
POST <company internal Agent gateway service>/agent-api/v1/assistant/context-cards
```

The browser and product UI still call same-origin `/agent-api` on
`dashboard.clinkbill.dev`; the Agent gateway URL is a backend runtime detail,
not the dashboard product URL.

The proxy must derive identity from the authenticated merchant-console session,
not from the browser payload:

```text
tenant_id   = current tenant
merchant_id = current merchant/store
person_id   = current login person
```

Then overwrite these trusted backend headers when forwarding:

```text
X-Agent-BFF-Tenant-Id: <tenant_id>
X-Agent-BFF-Merchant-Id: <merchant_id>
X-Agent-BFF-Person-Id: <person_id>
```

Before setting them, remove every browser-supplied `X-Agent-BFF-*` header and
recursively strip `auth_context`, `identity_scope`, `tenant_id`, `merchant_id`,
and `person_id` variants from the JSON body. The assistant gateway must be
reachable through an internal-only service route, not from the public dashboard
ingress.

## Request Shape

The dashboard frontend sends public fields only:

```json
{
  "caller": "clinkbill-web-antd",
  "message": "Checkout Session 应该怎么创建和接入？",
  "page_context": {
    "url": "/developer",
    "title": "Developers",
    "product_area": "Developers",
    "entity_type": "developer",
    "visible_section": "Developer:Webhooks",
    "visible_text": "Developers | Webhooks",
    "scroll_percent": 0,
    "safe_metadata": {
      "app": "web-antd",
      "environment": "default",
      "has_merchant": true,
      "locale": "zh-CN",
      "route_name": "Developer",
      "route_pattern": "/developer"
    }
  },
  "conversation": {
    "conversation_id": "support_session_xxx",
    "session_id": "support_session_xxx",
    "preferred_language": "zh-CN"
  }
}
```

The Vue integration and standalone widget do not scrape broad `main`, `body`,
or generic content containers. Hosts must opt in a non-customer summary with
`data-assistant-safe-context`. Do not mark names, emails, phone numbers,
customer/order/transaction identifiers, or amounts as safe context. The Agent
backend applies a second PII-redaction pass before model input.

`page_context` is a safe answer-quality summary. It must not include hidden form
data, raw customer records, raw payment requests, webhook bodies, cookies,
tokens, API keys, OTPs, card numbers, identity documents, or any browser-chosen
tenant/merchant/person identity.

## Reference Artifacts

- The Java `clink-gateway` BFF is the production target for
  `dashboard.clinkbill.dev`: it validates Sa-Token/session identity, overwrites
  trusted identity headers, and streams `/query-stream` chunks.
- `scripts/deploy/assistant-agent-bff.mjs` is a portable Node BFF for local
  smoke, preview, or migration fallback deployments.
- `scripts/deploy/assistant-session-resolver.mjs` is an optional host adapter
  for backends that inject authenticated identity into the Node request object.
- `scripts/deploy/templates/spring-cloud-gateway/` is a Spring Cloud Gateway
  reference implementation for the real B-end team.
- `scripts/deploy/templates/nginx-dashboard-assistant/` is only a route-order
  and reverse-proxy template. It proxies `/agent-api` to Java `clink-gateway`
  and disables buffering for SSE; it does not make static nginx a production
  BFF.

## Validation

Targeted checks:

```bash
pnpm run test:assistant-bff
pnpm run verify:dashboard-assistant-backend
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
```

After production deployment:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev --require-success
```

The successful probe must use a real logged-in dashboard session. The browser
still sends no trusted identity headers of its own.

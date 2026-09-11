# Clink Dashboard Assistant Internal Overview

Status date: 2026-07-16

Audience: Clink internal frontend, B-end backend, gateway, support, and deployment owners.

This document describes the merchant dashboard assistant end to end: what is
already wired, which URLs are used, which backend configuration is required,
and what must still be verified before a production claim.

Important security boundary: this document intentionally does not contain live secret values. Internal documentation, GitLab, chat logs, screenshots, release zips, and browser-visible config are not secret stores. The tables below list every required secret name, where it is used, and where the authorized owner must inject the real value.

## 1. One-Sentence Summary

The assistant is a Clink merchant-console support agent embedded in the B-end
dashboard. The browser calls same-origin `/agent-api`; the Java B-end gateway
validates the logged-in session, strips browser-supplied identity fields,
overwrites trusted tenant/merchant/person headers, and forwards to the internal
assistant gateway.

## 2. Current Truth

### Already Proven

- Real merchant dashboard frontend skeleton from `merchant-portal-refactor`.
- Assistant frontend entry mounted in the dashboard.
- Same-origin browser calls to `/agent-api/v1/assistant/*`.
- Context cards endpoint.
- Java `clink-gateway` BFF endpoints for `context-cards`, `query`, and
  `query-stream`, with SSE chunk passthrough verified locally.
- Node BFF SSE streaming endpoint remains available for local verification
  fallback, not as the production `dashboard.clinkbill.dev` topology.
- Local LAN verification route reachable from another machine on the same network.
- Assistant gateway can answer page/developer/support questions.

### Data Boundary

- Real enterprise merchant data is not present in the frontend GitLab repo.
- Analytics values, balances, transactions, subscriptions, payouts, and customer counts come from real backend services only after the production dashboard/backend route is connected.
- Local verification login is not a production merchant login.
- Local identity values are test examples, not production tenant/person truth.

### Production Boundary

Production is not complete until the live dashboard bundle and the real B-end backend both prove:

- `https://dashboard.clinkbill.dev/` serves the assistant-enabled frontend bundle.
- `POST /agent-api/v1/assistant/query` returns JSON before SPA fallback.
- `POST /agent-api/v1/assistant/context-cards` returns JSON before SPA fallback.
- If streaming is required, `POST /agent-api/v1/assistant/query-stream` returns `text/event-stream` with chunk passthrough and buffering disabled.

## 3. Repositories And Main Code Areas

| Area | Location |
| --- | --- |
| B-end frontend repo | `git@gitlab.clinkpay.team:clink/merchant-portal-refactor.git` |
| Standalone customer-support repo | this repository root |
| B-end frontend repo | external checkout of `git@gitlab.clinkpay.team:clink/merchant-portal-refactor.git` |
| Assistant package | this repository root |
| Assistant gateway runtime | `services/gateway/` |
| Frontend assistant API client | `apps/web-antd/src/api/assistant-support.ts` |
| Frontend assistant UI | `apps/web-antd/src/components/assistant-support/src/assistant-support.vue` |
| Frontend page context mapper | `apps/web-antd/src/components/assistant-support/src/context.ts` |
| Portable Node BFF | `scripts/deploy/assistant-agent-bff.mjs` |
| Java gateway BFF files | `integrations/java-gateway/files/` |
| Java gateway controller | `src/main/java/com/clink/gateway/controller/AgentApiBffController.java` |
| Java gateway identity resolver | `src/main/java/com/clink/gateway/assistant/AgentApiBffIdentityResolver.java` |
| Java gateway filter template | `scripts/deploy/templates/spring-cloud-gateway/AssistantAgentApiGatewayFilter.java` |

## 4. URLs

### Product And Verification URLs

| Purpose | URL |
| --- | --- |
| Merchant dashboard product entry | `https://dashboard.clinkbill.dev/` |
| Quickstart page | `https://dashboard.clinkbill.dev/developer/quickstart` |
| Analytics page | `https://dashboard.clinkbill.dev/analytics` |
| Same-origin Agent API | `https://dashboard.clinkbill.dev/agent-api/v1/assistant/*` |
| Local product verification | Internal auto-assigned port in `.run/local-product/session.env` |
| Package local verification gateway | `http://localhost:8787/` |
| Package local debug contract default | `http://127.0.0.1:8787` |
| Local CC Switch proxy | `http://127.0.0.1:15721` |

### Public / Preview / Production URLs

| Purpose | URL |
| --- | --- |
| Stable assistant gateway runtime | `<company internal Agent gateway service>/` |
| Assistant gateway health | `<company internal Agent gateway service>/health` |
| Feishu event callback | `<company internal Agent gateway service>/v1/integrations/feishu/events` |
| Merchant assistant staging app target | `<company dashboard staging app>/` |
| Production dashboard | `https://dashboard.clinkbill.dev/` |
| Production dashboard API prefix | `https://dashboard.clinkbill.dev/prod-api` |
| Production dashboard config source | `https://dashboard.clinkbill.dev/_app.config.js` |
| Clink public docs | `https://docs.clinkbill.com` |
| Clink UAT API used in developer examples | `https://uat-api.clinkbill.com` |
| Feishu Open Platform API | `https://open.feishu.cn/open-apis` |
| Company-approved model gateway used by Agent runtime | `<company private/self-hosted model gateway>` |

### Same-Origin Browser Endpoints

The browser should call only same-origin routes:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

The browser must not call the model provider, backend credential endpoints,
runtime storage APIs, or the internal assistant gateway directly.

### Assistant Gateway Public Runtime Endpoints

These are backend/runtime endpoints exposed by the assistant gateway:

```text
GET  /health
GET  /openapi.json
POST /v1/assistant/query
POST /v1/assistant/context-cards
POST /v1/assistant/events
GET  /v1/assistant/events/stream
POST /v1/integrations/feishu/events
```

The B-end production integration should prefer `/agent-api/v1/assistant/*`, not direct browser calls to `/v1/assistant/*`.

## 5. Architecture

```text
Browser in merchant dashboard
  -> same-origin /agent-api/v1/assistant/*
  -> B-end backend or gateway
     - checks existing merchant-console login
     - derives tenant_id / merchant_id / person_id
     - strips browser-supplied identity fields
     - overwrites trusted X-Agent-BFF tenant / merchant / person headers
  -> assistant gateway
     - accepts traffic only from approved internal backend routes
     - builds assistant.identity_scope.v1
     - retrieves docs/knowledge/context cards
     - calls model adapter when enabled
     - returns JSON or SSE
  -> browser assistant UI
```

## 6. Identity And Security Contract

Browser-provided identity is not trusted.

The backend must strip these fields recursively from browser request bodies before forwarding:

```text
auth_context
identity_scope
tenant_id
merchant_id
person_id
```

The backend then overwrites these headers from the authenticated session:

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
```

The browser cannot set or override them. The Agent service must remain
internal-only so direct browser traffic cannot bypass Java session validation.

## 7. SSE Streaming Requirement

SSE is required only if the product wants token-by-token or chunk-by-chunk UI streaming.

Required production behavior:

```text
POST /agent-api/v1/assistant/query-stream
Accept: text/event-stream
Response Content-Type: text/event-stream
Response Cache-Control: no-cache, no-store, no-transform
Response X-Accel-Buffering: no
Response Transfer: chunked / no Content-Length
```

The BFF/gateway must not buffer the upstream stream into a full string. It must read upstream chunks and flush them downstream.

Current status:

- Node BFF: supports `/query-stream` and chunk passthrough.
- Java `clink-gateway`: local targeted checks covered the Agent BFF
  controller/identity resolver path, and `/query-stream` returned
  `text/event-stream` with streamed `start` / `delta` / `done` chunks through
  the local Java gateway.
- Fallback if SSE is not ready: use synchronous JSON `POST /agent-api/v1/assistant/query`.

## 8. Capability Scope

### Supported In MVP

- Page-aware support answers.
- Developer quickstart guidance.
- Checkout Session, webhooks, API key, SDK, CLI, and integration help.
- Context cards based on current dashboard page.
- Streaming answers when `/query-stream` is available.
- Feishu bot channel for internal text-message support.
- Read-only guidance and handoff style answers.

### Not Supported In MVP

- Direct reading of a real merchant's private transactions, balances, payouts, customers, or subscriptions.
- Refund execution.
- Payment/order mutation.
- Subscription mutation.
- Endpoint/webhook mutation.
- Secret creation from the browser.
- Production business actions without separate policy gates, audit, and approvals.

When asked for private account data before backend data tools exist, the assistant should say it cannot directly read the live account data yet and should guide the user to the correct dashboard page or support escalation.

## 9. Real Data Boundary

The frontend repo contains the B-end page skeleton and API call code, not the real enterprise database.

The dashboard home/analytics cards call backend APIs such as:

```text
/prod-api/platform/merchant/data/today
/prod-api/platform/merchant/data/overview/day
/prod-api/platform/merchant/data/balance
```

If the local BFF does not seed responses for those endpoints, the cards will show 0 or empty charts. This means the local verification route is not connected to real business data; it does not mean the assistant integration failed.

## 10. Non-Secret Runtime Configuration

### Frontend

| Key | Example / Value | Notes |
| --- | --- | --- |
| `VITE_APP_TITLE` | `Clink` | Browser-visible. |
| `VITE_BASE` | `/` | Browser-visible. |
| `VITE_GLOB_API_URL` | `/prod-api` or `https://dashboard.clinkbill.dev/prod-api` | Browser-visible API prefix. |
| `VITE_GLOB_CONFIG_SOURCE_URL` | `https://dashboard.clinkbill.dev/_app.config.js` | Browser-visible. |
| `VITE_GLOB_APP_CLIENT_ID` | `e5cd7e4891bf95d1d19206ce24a7b32e` | Public client id already present in frontend env example. |
| `VITE_GLOB_SSE_ENABLE` | `false` | Existing dashboard config flag; assistant SSE is controlled by assistant client/runtime support. |
| `VITE_CLINK_ASSISTANT_BASE_URL` | `/agent-api` | Must stay same-origin in production. |
| `VITE_CLINK_ASSISTANT_ALLOW_CROSS_ORIGIN` | `false` | Do not enable for production dashboard. |

### BFF / Gateway

| Key | Example / Value | Notes |
| --- | --- | --- |
| `assistant.agent-api-bff.enabled` | `true` | Java gateway config. |
| `assistant.agent-api-bff.upstreamBaseUrl` | `<company internal Agent gateway service>` | Java gateway assistant upstream. |
| `assistant.agent-api-bff.upstreamTimeoutMs` | `300000` | Java gateway upstream timeout for SSE. |
| `assistant.agent-api-bff.maxBodyBytes` | `65536` | Java gateway max request body. |
| `ASSISTANT_GATEWAY_BASE_URL` | `<company internal Agent gateway service>` | Node BFF assistant upstream. |
| `ASSISTANT_BFF_MAX_BODY_BYTES` | `65536` | Node BFF body limit. |
| `ASSISTANT_BFF_UPSTREAM_TIMEOUT_MS` | `300000` | Node BFF upstream timeout. |

### Local Verification Identity

These are for local verification only. Do not use them for production authorization.

| Key | Example / Value |
| --- | --- |
| `ASSISTANT_BFF_ALLOW_DEMO_IDENTITY` | local-only compatibility flag |
| `ASSISTANT_BFF_DEMO_IDENTITY_SCOPE` | example local identity scope |
| `ASSISTANT_BFF_DEMO_ROLES` | example local roles |
| `ASSISTANT_BFF_DEMO_SCOPES` | example local scopes |

## 11. Secret Configuration Inventory

Real values must be injected through secret manager, Nacos/config center, Kubernetes secrets, CI secret store, or an operator's local hidden prompt. They must not be written into this file.

The dashboard-to-Agent handoff adds no signing key or extra anti-replay secret.
Trust comes from Java session validation plus the internal service boundary.
The remaining secret inventory below belongs to independent Agent capabilities,
not to the `/agent-api` identity hop.

### Model Provider

| Secret name | Used by | Purpose | Fill value in |
| --- | --- | --- | --- |
| `LLM_API_KEY` | Assistant gateway model adapter | OpenAI-compatible model auth | Backend env / hidden prompt |
| `LLM_BASE_URL` | Assistant gateway model adapter | Example `<company private/self-hosted model gateway>` | Config |
| `LLM_API_STYLE` | Assistant gateway model adapter | Example `responses` | Config |
| `LLM_MODEL` | Assistant gateway model adapter | Example `<company-approved-model-name>` | Config |
| `ANTHROPIC_API_KEY` | Assistant gateway Anthropic-compatible adapter | Required only if proxy requires auth | Backend env |
| `ANTHROPIC_BASE_URL` | Assistant gateway Anthropic-compatible adapter | Example `http://127.0.0.1:15721` | Config |
| `ANTHROPIC_MODEL` | Assistant gateway Anthropic-compatible adapter | Example `claude-opus-4-8` | Config |

### Gateway Tokens

| Secret name | Used by | Purpose | Fill value in |
| --- | --- | --- | --- |
| `AGENT_GATEWAY_TOKEN` | Local verification / gateway | Flat local auth token | Local hidden env |
| `AGENT_GATEWAY_BROWSER_TOKEN` | Local verification / gateway | Browser verification token | Local hidden env |
| `AGENT_GATEWAY_TOKENS` | Gateway | Accepted token set | Secret manager |
| `AGENT_GATEWAY_TOKEN_TENANTS` | Gateway | Tenant/person scoped token bindings | Secret manager |
| `AGENT_GATEWAY_OPERATOR_TOKEN_TENANTS` | Gateway | Backend-only operator/review token bindings | Secret manager |

### Durable Stores

| Secret name | Used by | Purpose | Fill value in |
| --- | --- | --- | --- |
| `DYNAMODB_RUNTIME_TABLE` | Run/idempotency/conversation/event store | Shared runtime table | Config |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN` | DynamoDB client | AWS credentials when IAM/workload identity is unavailable | Secret manager |
| `KNOWLEDGE_ADDITIONAL_PATHS` | Knowledge adapter | Extra local JSON knowledge files | Config |

### Feishu

| Secret name | Used by | Purpose | Fill value in |
| --- | --- | --- | --- |
| `FEISHU_WEBHOOK_VERIFICATION_TOKEN` | Feishu adapter | Verifies event subscription callback | backend secret |
| `FEISHU_APP_ID` | Feishu sender | App id | backend secret |
| `FEISHU_APP_SECRET` | Feishu sender | App secret | backend secret |
| `FEISHU_SEND_ENABLED` | Feishu sender | `true` enables live replies | Config |
| `FEISHU_API_BASE_URL` | Feishu sender | `https://open.feishu.cn/open-apis` | Config |
| `FEISHU_DELIVERY_TIMEOUT_MS` | Feishu sender | Example `10000` | Config |
| `FEISHU_TOKEN_TTL_SKEW_MS` | Feishu sender | Example `60000` | Config |

### Clink Merchant Developer Secrets Referenced By Assistant Answers

These are not assistant infrastructure secrets, but the assistant may tell merchants how to use them.

| Secret name | Used by | Purpose |
| --- | --- | --- |
| `CLINK_SECRET_KEY` | Merchant backend | Server-side API auth for Clink API examples |
| `CLINK_WEBHOOK_SIGNING_KEY` | Merchant backend | Webhook signature verification |

## 12. Deploy And Verification Commands

### Local Dashboard Verification

```sh
npm run verify
```

### Product Checkout Verification

```sh
cd "$DASHBOARD_PRODUCT_ROOT"
pnpm run smoke:assistant-fast
```

### Production Release Package Checks

```sh
pnpm test:assistant-bff
pnpm run verify:dashboard-assistant-backend
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
pnpm run build:dashboard-assistant
pnpm run release:dashboard-assistant
```

### Live Dashboard Verification

```sh
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev --require-success
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

### Feishu Secret Import

```sh
inject Feishu secrets through company secret manager
deploy the Agent gateway image on the company container platform
curl -fsS <company internal Agent gateway service>/health
```

The import script prompts for Feishu secrets. Do not pass them directly on the shell command line.

## 13. What Each Team Owns

| Team / Owner | Responsibility |
| --- | --- |
| B-end frontend | Mount assistant UI, page context mapping, same-origin API client, no browser secrets. |
| B-end backend / gateway | Session auth, tenant/merchant/person derivation, `/agent-api` route, identity stripping, trusted identity headers, SSE passthrough. |
| Assistant gateway | Internal service boundary, answer orchestration, context cards, model adapter, Feishu adapter. |
| Deployment owner | Secret injection, container platform/Nacos/config center settings, live verification, rollback. |
| Support/product owner | Define answer scope, escalation language, what private merchant data can or cannot be queried. |

## 14. Production Readiness Checklist

- [ ] Frontend bundle includes assistant assets.
- [ ] `/agent-api` is routed before SPA fallback.
- [ ] `/agent-api/v1/assistant/query` returns JSON.
- [ ] `/agent-api/v1/assistant/context-cards` returns JSON.
- [ ] `/agent-api/v1/assistant/query-stream` returns SSE if streaming is enabled.
- [ ] B-end backend derives identity from Sa-Token/session, not browser body.
- [ ] Browser identity fields are stripped recursively.
- [ ] Java overwrites trusted tenant, merchant, and person headers.
- [ ] Assistant gateway is not reachable from the browser or public dashboard ingress.
- [ ] Run/idempotency store is shared for multi-instance production.
- [ ] Model key is backend-only.
- [ ] Feishu secrets are backend-only.
- [ ] No secrets are present in frontend env, GitLab docs, screenshots, logs, or release zips.
- [ ] Live verifier passes against `https://dashboard.clinkbill.dev`.

## 15. Current Open Items

1. Real B-end production route/config must be deployed; local/gateway proof is not the same as `dashboard.clinkbill.dev`.
2. Production nginx/edge must disable buffering for `/agent-api/v1/assistant/query-stream` and pass live SSE verification.
3. If local verification needs non-empty Analytics/Transactions/Balances, seed local BFF data explicitly and label it as local verification data.
4. If the assistant should answer account-specific questions, backend tools must be added with authorization, audit, and read-only policy first.
5. If Feishu is used beyond a single warm instance, add a durable delivery ledger before multi-instance scaling.

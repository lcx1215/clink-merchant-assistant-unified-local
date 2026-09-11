# Customer Support Hybrid Architecture

Protocol entry for the real B-end frontend/backend integration:
`docs/customer-support-agent-integration-protocol.zh-CN.md`.

## Decision

Use a hybrid architecture:

```text
Clink dashboard UI
  -> same-origin /agent-api
  -> B-end backend or session-aware BFF
  -> independent customer-support agent brain
  -> knowledge, tools, model gateway, channel adapters
```

The agent brain stays independent. The dashboard receives only a thin
`AssistantSupport` UI and same-origin API calls. This keeps the assistant usable
from the dashboard, Feishu, preview pages, and future channels without copying
the brain into each frontend.

## Why Not Deep Frontend Embedding

Deeply embedding the whole assistant into the Clink frontend would make the
frontend responsible for concerns it cannot safely own:

- model/provider configuration;
- gateway tokens and runtime credentials;
- tenant, merchant, and person identity derivation;
- tool authorization;
- Feishu and future channel adapters.

The frontend should collect safe page context and render replies. It must not
become the authorization boundary.

## Runtime Pieces

### Dashboard Thin UI

Files:

```text
apps/web-antd/src/layouts/basic.vue
apps/web-antd/src/layouts/auth.vue
apps/web-antd/src/components/assistant-support/
apps/web-antd/src/api/assistant-support.ts
```

Responsibilities:

- mount the assistant entry in logged-in merchant dashboard surfaces;
- collect safe page context;
- call same-origin `/agent-api/v1/assistant/query`;
- call same-origin `/agent-api/v1/assistant/context-cards`;
- render only public answer/source/card fields.

### Same-Origin Agent API

Production browser contract:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/context-cards
```

Responsibilities:

- authenticate the existing dashboard session;
- derive `tenant -> merchant/store -> backend login person` server-side;
- strip browser-supplied identity fields;
- overwrite trusted tenant, merchant, and person headers;
- return JSON public projections only.

This route must be matched before the SPA fallback. Returning `index.html` from
`/agent-api` is a deployment failure.

Production is complete only when the same-origin route has a real backend
identity boundary:

- session resolver derives tenant, merchant/store, and person from the existing
  merchant-console login state;
- Java BFF recursively strips browser identity fields and forwards trusted
  tenant, merchant, and person headers to the assistant gateway;
- assistant gateway stays on an internal-only service route that is unavailable
  to the browser and public dashboard ingress;
- assistant gateway uses a shared run-idempotency store in multi-instance
  production so retries and duplicate tracked-run submissions dedupe across all
  replicas.

Demo identity is valid for local or preview stacks only.
Local JSONL run storage and per-machine SQLite run storage are valid only for
local, preview, or single-machine stacks.

### Independent Agent Brain

Active package:

```text

```

Responsibilities:

- answer orchestration;
- knowledge retrieval;
- context-card selection;
- public projection of answers;
- Feishu webhook normalization and reply planning;
- model gateway and tool adapters;
- event/run persistence and operator evidence.

### Feishu Channel

Feishu should call the independent brain through the gateway channel adapter.
It should not depend on Clink dashboard UI code. Answer quality should match the
same backend knowledge/model path, with less page context unless the channel
adds its own safe context.

## Production Deployment Shape

Product URL:

```text
https://dashboard.clinkbill.dev/
```

Backend runtime detail:

```text
<company internal Agent gateway service>/
```

The company container platform hosts the Agent gateway, but that backend URL is not the product dashboard URL.
The dashboard product is considered released only after:

- `dashboard.clinkbill.dev` serves a bundle containing `assistant-support`;
- same-origin `/agent-api/v1/assistant/*` returns JSON;
- no browser bundle exposes gateway tokens, deployment tokens, model keys,
  runtime credentials, or preview tokens.

## Build And Verify

Build the dashboard bundle from the package root:

```bash
pnpm run build:dashboard-assistant
```

Create the non-secret release handoff for the real dashboard deployer:

```bash
pnpm run verify:dashboard-assistant-backend
pnpm run release:dashboard-assistant
```

The generated `exports/dashboard-assistant-release-*` folder contains the
deployable `dist/` archive, checksums, manifest, and the exact live verifier
command. It is the artifact to hand to the dashboard deployer when direct
production publish access is not available from this workspace.

Verify the live production domain after the dashboard deployer publishes the
bundle and `/agent-api` route:

```bash
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

Run the local full product stack:

```bash
LOCAL_PRODUCT_REBUILD=0 ./scripts/start-local-product-stack.sh
./scripts/smoke-local-product-stack.sh
```

The product entry is always:

```text
https://dashboard.clinkbill.dev/
```

Local verification uses an automatically allocated internal port recorded in
the private `.run/local-product/session.env`; it is not a product URL.

## Rollback

Rollback is two-sided:

- restore the previous dashboard static bundle;
- disable or remove `/agent-api` before it can return malformed data.

If the UI rolls forward but `/agent-api` rolls back to SPA HTML, the assistant
will fail in the browser. Treat frontend bundle and `/agent-api` route as one
release unit.

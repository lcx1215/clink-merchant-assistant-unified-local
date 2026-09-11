# Dashboard Assistant Production Handoff

This package is ready for a production dashboard release only after the real
`dashboard.clinkbill.dev` deployment serves this build and routes `/agent-api`
before the SPA fallback.

Start with `docs/customer-support-agent-integration-protocol.zh-CN.md` for the
B-end frontend/backend protocol boundary. This handoff is the production deploy
checklist for the same contract.

## Current Local Build

Local production build artifacts are in:

```text
dist/
```

Expected assistant markers in the current build:

```text
dist/static/js/assistant-support-B-Kfk9vA.js
dist/static/css/assistant-support-CekwRwy2.css
dist/static/js/basic-BaqA5fDR.js
```

The logged-in dashboard mount is:

```text
apps/web-antd/src/layouts/basic.vue
```

The login page intentionally has no assistant mount because production
`/agent-api` requires an authenticated dashboard session:

```text
apps/web-antd/src/layouts/auth.vue
```

The browser API client defaults to same-origin:

```text
/agent-api/v1/assistant/query
/agent-api/v1/assistant/query-stream
/agent-api/v1/assistant/context-cards
```

## What Production Must Deploy

1. Publish this package's `dist/` directory as the dashboard frontend bundle for
   `https://dashboard.clinkbill.dev/`.
2. Add a same-origin backend or edge route for:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

3. Make sure `/agent-api` is matched before the SPA fallback. Requests to
   `/agent-api/v1/assistant/context-cards` and
   `/agent-api/v1/assistant/query` must return JSON, even when they are JSON
   401/500 errors. `/agent-api/v1/assistant/query-stream` must return
   `text/event-stream` for successful streaming responses. None of these routes
   may return `index.html`.
4. Derive identity server-side from the existing merchant-console session:

```text
tenant -> merchant/store -> backend login person -> assistant.session.v1
```

5. Keep browser code credential-free. Do not expose gateway tokens, deployment
   tokens, model keys, runtime credentials, cookies from another domain, or
   preview tokens to the browser.

## Production Backend Requirements

The dashboard frontend bundle is only half of the release. The production B-end
backend or session-aware edge layer must provide these three backend-only
pieces:

1. Session resolver:
   authenticate the existing merchant-console session and derive
   `tenant_id`, `merchant_id`, and `person_id` server-side.
2. Trusted identity forwarding:
   recursively strip browser identity fields and overwrite
   `X-Agent-BFF-Tenant-Id`, `X-Agent-BFF-Merchant-Id`, and
   `X-Agent-BFF-Person-Id` from the authenticated backend session.
3. Internal Agent boundary:
   keep the assistant gateway reachable only through approved internal
   Service/DNS from trusted backend workloads.
4. Shared tracked-run idempotency:
   configure a shared run store such as DynamoDB/AWS runtime APIs for production replicas so
   retries and duplicate run submissions dedupe across all instances.

Preview-only shortcuts are not production boundaries:

- do not use `ASSISTANT_BFF_DEMO_IDENTITY_SCOPE` in production;
- do not allow browser request bodies to set `identity_scope`, `auth_context`,
  `tenant_id`, `merchant_id`, or `person_id`;
- do not use local JSONL or per-machine SQLite for tracked-run idempotency in
  multi-replica production;
- do not put gateway tokens, model keys, runtime credentials, deployment tokens,
  or preview tokens in Vite env, frontend code, browser storage, logs,
  URLs, screenshots, or static nginx config.

## Backend Adapter Options

Preferred production shape:

```text
clink-gateway Java gateway owns /agent-api
```

It authenticates the existing dashboard session with Sa-Token/LoginHelper/
MerchantHelper, derives tenant/merchant/person, overwrites trusted identity
headers, and forwards to the assistant gateway. This is the production shape
for `dashboard.clinkbill.dev`; the portable Node BFF is not in the production
request path.

Portable Node adapter included for local smoke, preview, or migration fallback:

```text
scripts/deploy/Dockerfile.assistant-bff
scripts/deploy/assistant-agent-bff.mjs
scripts/deploy/assistant-session-resolver.mjs
scripts/deploy/verify-dashboard-assistant-agent-api.mjs --require-success
scripts/deploy/templates/nginx-dashboard-assistant/README.md
scripts/deploy/templates/nginx-dashboard-assistant/dashboard-assistant.conf
```

This adapter can serve `dist/` and handle `/agent-api` for package verification,
but production should use the Java gateway route above. Static nginx alone is
not enough because it cannot safely derive identity.

If the dashboard edge stays on nginx, use the nginx template only as a route
order and reverse-proxy guide: `/agent-api` must proxy to `clink-gateway` before
`try_files ... /index.html`. For `/query-stream`, nginx must disable proxy
buffering so Java gateway SSE chunks reach the browser immediately.

## Required Verification

Run before handing the release to the dashboard deployer:

```bash
pnpm test:assistant-bff
pnpm run verify:dashboard-assistant-backend
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
pnpm run build:dashboard-assistant
pnpm run release:dashboard-assistant
```

With a real logged-in dashboard session, require successful JSON and SSE:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success
```

This proves the same-origin routes work with the existing dashboard login. The
trusted identity values remain backend-derived and are never supplied by the
browser body.

The build helper creates a temporary non-secret `.env.production` only when the
zip package does not already contain one. If the real dashboard deployment uses
a different business API prefix, set `VITE_GLOB_API_URL` in the deploy
environment before building. Do not put secrets in `.env.production`.

`pnpm run release:dashboard-assistant` writes a non-secret deploy handoff under
`exports/dashboard-assistant-release-*`. That folder contains a release
manifest, checksums, a README for the dashboard deployer, and a `dist/` tarball.
`exports/` is intentionally ignored by git because it is a generated handoff
artifact, not source code.

`pnpm run verify:dashboard-assistant-release-package` checks that the current
release package manifest, `dist/` tarball, SHA-256 files, README commands, and
copied B-end handoff files are internally consistent before the package is sent
to the dashboard deployer.

`pnpm run smoke:dashboard-assistant-release-local` extracts the current release
tarball, starts the assistant BFF against a local fake assistant gateway,
verifies trusted tenant, merchant, and person headers, verifies browser-supplied
identity fields are stripped, and probes JSON plus SSE `/agent-api` routes.

`pnpm run verify:dashboard-assistant-backend` checks the production backend
handoff docs and the Spring Cloud Gateway template for the required same-origin
routes, backend-derived identity resolver seam, trusted identity headers,
internal Agent service boundary, SSE no-buffering settings, and obvious
secret-like material.

Use `docs/dashboard-assistant-bend-deploy-checklist.md` as the B-end release
checklist when wiring the real `dashboard.clinkbill.dev` route order, session
resolver, trusted identity forwarding, internal Agent boundary, and live
verification.

Run after deploying to the real dashboard domain:

For successful authenticated probes, inject merchant-console login headers from
a controlled runner through `DASHBOARD_ASSISTANT_AGENT_API_AUTHORIZATION`,
`DASHBOARD_ASSISTANT_AGENT_API_COOKIE`,
`DASHBOARD_ASSISTANT_AGENT_API_CLIENT_ID`, or
`DASHBOARD_ASSISTANT_AGENT_API_SA_TOKEN`, then add `--require-success`. The
verifier does not include those values in its JSON report.

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev --require-success
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

The agent API verifier is useful for the B-end team before or during frontend
publish because it checks only the `/agent-api` JSON route contract. A 401 or
403 JSON response is acceptable when the caller has no merchant-console session;
HTML, 404, 405, 501, 5xx, invalid JSON, or inconsistent error shape is not.

The live check must pass all of these:

- live JS bundle contains assistant markers such as `assistant-support`,
  `agent-api`, `context-cards`, or `assistant/query`;
- `POST /agent-api/v1/assistant/context-cards` returns JSON;
- `POST /agent-api/v1/assistant/query` returns JSON;
- `POST /agent-api/v1/assistant/query-stream` returns `text/event-stream` with
  an initial SSE event when streaming is enabled;
- `/agent-api` is not swallowed by the SPA fallback HTML.

## Current Live Gap Observed On 2026-07-08

Read-only live verification showed the current production dashboard is still
serving old bundles:

```text
/static/js/index-yjwxEUgJ.js
/static/js/index-DKdddCmY.js
```

Those live bundles did not contain assistant markers, and `/agent-api/...`
returned `text/html` SPA fallback instead of JSON. That means the assistant is
not yet deployed to the real dashboard domain even though the local product
build contains the assistant.

## Rollback

Frontend rollback is the previous dashboard static bundle. Backend rollback is
to remove or disable the `/agent-api` route while preserving the existing SPA
fallback. The browser assistant entry will stop working if either side rolls
back, so rollback should be treated as a single dashboard release unit.

# Dashboard Assistant Final Delivery Checklist

Product URL:

```text
https://dashboard.clinkbill.dev/
```

This is the final handoff checklist for product, frontend, and B-end owners.
Agent gateway URLs are assistant runtime or preview details only; they are not the
merchant dashboard URL.

Start with `docs/customer-support-agent-integration-protocol.zh-CN.md` for the
short B-end frontend/backend protocol boundary. Use this checklist for final
Go/No-Go and release ownership.

## Current Package

This source handoff does not contain a deployable dashboard `dist/` archive.
The 2026-07-09 frontend package is retired because it predates the current
lock-screen, identity-switch, stale-SSE, feature-flag, and safe-context changes.

The frontend owner must first merge the current source slice into
`merchant-portal-refactor`, then run the real UAT build. Only that build may
produce a new release ID, archive, manifest, and SHA-256 checksums.

Current live status:

```text
live_status: not_deployed / failed_live_gap
```

Read-only live checks showed old dashboard bundles and `/agent-api` returning
HTML/405. Keep this status until the post-deploy live verifier passes.

## Ownership

Fill these before the production release window:

```text
product owner:
frontend owner:
B-end owner:
release owner:
acceptance owner:
rollback owner:
```

## Product Acceptance

The assistant is product-complete only when all of these are true:

- merchant users open `https://dashboard.clinkbill.dev/` and keep the original
  dashboard domain;
- logged-in dashboard pages mount the assistant;
- pre-login pages do not mount this assistant because production `/agent-api`
  requires login; public onboarding support would need a separate restricted
  endpoint;
- left-navigation page changes still keep the assistant available;
- assistant suggestions and answers use the current page context and product
  docs;
- no user-facing product URL points to an Agent gateway runtime domain;
- visible errors are readable and do not expose backend internals;
- support scope is clear: the assistant can guide dashboard onboarding,
  payments, webhooks, balances, refunds, subscriptions, and go-live questions;
  account-specific money movement or credential changes still require approved
  backend tools or human support.

## Frontend Acceptance

The dashboard frontend release must publish a newly built bundle from the
current source slice. The live dashboard JS must contain assistant markers such
as:

```text
assistant-support
agent-api
context-cards
assistant/query
```

The frontend must call only same-origin paths:

```text
/agent-api/v1/assistant/query
/agent-api/v1/assistant/query-stream
/agent-api/v1/assistant/context-cards
```

The frontend must not receive gateway tokens, model keys, runtime credentials,
deployment tokens, preview tokens, or cross-domain cookies.

Frontend QA must cover:

- logged-in dashboard page;
- auth/login page does not call `/agent-api`;
- route changes from the left navigation;
- `/agent-api` JSON 401 or 403;
- `/agent-api` JSON 500 or upstream timeout;
- network failure;
- assistant open, close, suggestion card click, query submit, and retry.

## B-end Acceptance

The production B-end or session-aware edge must own `/agent-api`.

Required route order:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
SPA fallback / index.html
```

`query` and `context-cards` must return `application/json` for success and error
responses. Successful `query-stream` must return `text/event-stream` with
buffering disabled. No `/agent-api` route may return the SPA HTML fallback.

Required identity boundary:

```text
tenant -> merchant/store -> backend login person -> assistant.session.v1
```

The B-end must derive this identity from the existing authenticated
merchant-console session. It must ignore or strip browser-supplied
`identity_scope`, `auth_context`, `tenant_id`, `merchant_id`, and `person_id`.

Required backend-only controls:

- overwrite trusted tenant, merchant, and person headers after validating the
  existing dashboard session;
- keep the assistant gateway on an internal-only service route;
- use shared run-idempotency storage for production replicas;
- keep runtime credentials in backend-only configuration.

## Go / No-Go

Do not announce product launch if any of these are true:

- the live dashboard bundle does not contain assistant markers;
- either `/agent-api` route returns HTML, 404, 405, 501, invalid JSON, or an
  inconsistent error shape;
- the B-end cannot derive tenant, merchant/store, and backend login person from
  the existing dashboard session;
- browser-supplied identity fields can affect assistant identity;
- the Agent can be reached directly from the browser or public dashboard ingress;
- Java does not overwrite trusted tenant, merchant, and person headers;
- production replicas use only local JSONL or per-machine SQLite for
  tracked-run idempotency;
- the rollback owner is not available during the release window.

It is acceptable for an unauthenticated browser probe to receive JSON 401 or
403, as long as the response is JSON and has the expected error shape.

## Launch Window Monitoring

During and after release, watch:

- `/agent-api` request volume, status codes, and non-JSON responses;
- session identity failures and missing trusted identity headers;
- assistant gateway latency and error rate;
- frontend JavaScript errors around assistant open/query/card actions;
- support escalation or human-handoff spikes;
- dashboard login/session resolver failures.

Roll back as one release unit if users lose the dashboard, `/agent-api` starts
returning HTML, valid sessions lose identity, or assistant UI causes dashboard
navigation/runtime errors.

## Current Known Gap

Read-only live checks on 2026-07-08 showed the real dashboard still served old
bundles and `/agent-api` returned HTML/405 instead of JSON. That means the
remaining production work is:

1. publish the current dashboard assistant bundle to `dashboard.clinkbill.dev`;
2. add same-origin `/agent-api` routing before SPA fallback;
3. wire production session validation, trusted identity forwarding, and the
   internal Agent service route.

No further UI polish is required to prove the hybrid architecture.

## Verification

Before deployment:

```bash
pnpm test:assistant-bff
pnpm run verify:dashboard-assistant-backend
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
```

After deployment:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

With a real logged-in dashboard session:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success
```

Acceptance requires both `/agent-api` routes to return JSON and the live
dashboard bundle to contain assistant markers.

## Source Of Truth

Active package:

```text
this repository root/
```

Do not recreate the old product-bound package layout inside this standalone
repo. Dashboard and Java gateway source checkouts are external company repos
and should be supplied explicitly when those release scripts are run.

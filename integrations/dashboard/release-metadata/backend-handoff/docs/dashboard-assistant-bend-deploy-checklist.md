# Dashboard Assistant B-end Deploy Checklist

Use this checklist when wiring the Clink dashboard assistant into the real
`https://dashboard.clinkbill.dev/` deployment.

Protocol entry: `docs/customer-support-agent-integration-protocol.zh-CN.md`.
This checklist is for the B-end owner who wires the real session, route order,
trusted identity forwarding, and assistant gateway network boundary.

## Route Order

- Add these same-origin routes before the SPA fallback:

```text
POST /agent-api/v1/assistant/context-cards
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
```

- If nginx owns the dashboard edge, adapt
  `scripts/deploy/templates/nginx-dashboard-assistant/dashboard-assistant.conf`
  so `location ^~ /agent-api/` appears before `location /`.
- `query` and `context-cards` must return `application/json` for success and
  error responses.
- Successful `query-stream` must return `text/event-stream`, `Cache-Control:
  no-cache, no-store, no-transform`, `X-Accel-Buffering: no`, and a chunked SSE
  event stream.
- No `/agent-api` route may return `index.html`, including 401, 403, 405, 500, or
  upstream timeout responses.
- `OPTIONS` is not required for same-origin dashboard calls. If an edge layer
  handles it anyway, it must not expose credentials or route secrets.

## Session Resolver

- Authenticate the existing merchant-console session server-side.
- Derive the assistant identity from that session:

```text
tenant -> merchant/store -> backend login person -> assistant.session.v1
```

- Strip or ignore browser-supplied identity fields:

```text
auth_context
identity_scope
tenant_id
merchant_id
person_id
```

- If tenant or merchant selection is missing, return a JSON 401 or 403 with the
  standard error shape:

```json
{
  "error": {
    "code": "assistant_bff_session_required",
    "message": "Assistant API request failed."
  }
}
```

## Trusted Identity Forwarding

- Remove any browser-supplied `X-Agent-BFF-*` or `X-Agent-Gateway-Token` headers
  before forwarding.
- Recursively strip browser body fields matching `auth_context`,
  `identity_scope`, `tenant_id`, `merchant_id`, and `person_id`, including
  camelCase and separator variants.
- Set `X-Agent-BFF-Tenant-Id`, `X-Agent-BFF-Merchant-Id`, and
  `X-Agent-BFF-Person-Id` from the authenticated backend session.

## Internal Agent Boundary

- Configure Java BFF `upstreamTimeoutMs=300000`.
- Keep the upstream on the independent Agent service port `19950`; production
  validation rejects demo, frontend, dashboard, and non-`19950` targets.
- Keep that upstream on private Service/DNS and block public dashboard/browser
  access to the Agent service.
- Use shared run-idempotency storage for production replicas. Local JSONL or
  per-machine SQLite is only for local, preview, or single-machine stacks.
- Require Agent `/health` to validate runtime-table string `pk`/`sk` keys and
  real `PutItem`, `TransactWriteItems`, `GetItem`, and consistent `Query`
  operations.
- Reject requests that do not arrive through the approved internal backend
  route or that lack a complete trusted identity scope.

## Frontend Bundle

- Publish the release `dist/` bundle under the real dashboard domain.
- Confirm the live dashboard bundles contain assistant markers such as:

```text
assistant-support
agent-api
context-cards
assistant/query
```

- The product entrypoint remains `https://dashboard.clinkbill.dev/`. Agent gateway URLs
  are backend/runtime details, not the dashboard URL to send to users.

## Verification

Run before handing the package to the dashboard deployer:

```bash
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
```

With a real logged-in dashboard session, require successful JSON and SSE:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success
```

Run after the B-end route and frontend bundle are deployed:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev --require-success
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

The verifier must prove:

- all `/agent-api` routes are registered before the SPA fallback and never HTML;
- live dashboard bundles include assistant markers;
- `POST /agent-api/v1/assistant/context-cards` returns JSON;
- `POST /agent-api/v1/assistant/query` returns JSON;
- `POST /agent-api/v1/assistant/query-stream` returns SSE when success is
  required, or JSON 401/403 when no merchant-console session is present.
- successful SSE contains `start`, `delta`, and `done` without `error`;
- `done.answer.reply` is non-empty and `model_status.degraded` is not `true`;
- the runtime table contains the scoped conversation/event records produced by
  the authenticated UAT query.

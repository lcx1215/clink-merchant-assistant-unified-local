# Nginx Dashboard Assistant Proxy Template

Use this template only when the real dashboard edge is nginx. In production,
nginx serves the dashboard `dist/` bundle and reverse-proxies `/agent-api/` to
`clink-gateway`, where the Java `AgentApiBffController` owns the BFF behavior.

Goal:

```text
https://dashboard.clinkbill.dev
  -> nginx
  -> /agent-api/* routed before SPA fallback
  -> clink-gateway Java BFF
  -> trusted tenant/merchant/person headers
  -> assistant gateway
```

This template does not make static nginx a production BFF. Static nginx cannot
derive the authenticated merchant-console session. It only preserves route
order and proxy settings; `clink-gateway` must validate the session, strip
browser identity fields, add trusted tenant/merchant/person headers, and
forward to the assistant gateway over an internal-only service route.

## Route Order

`/agent-api/` must be matched before the dashboard SPA fallback:

```text
location ^~ /agent-api/
location /
```

If `/agent-api` reaches `try_files ... /index.html`, the live verifier will show
`405 text/html` or HTML fallback instead of JSON.

## SSE Streaming

`/agent-api/v1/assistant/query-stream` uses Server-Sent Events. The nginx
location must disable buffering or streaming will be delayed into a single
response chunk or cut off by edge timeouts:

```nginx
proxy_buffering off;
proxy_request_buffering off;
proxy_cache off;
proxy_read_timeout 300s;
proxy_send_timeout 300s;
```

## Runtime Values

Replace the placeholder upstream names with real internal service names:

```text
clink_gateway_upstream -> clink-gateway internal service
dashboard_static_root  -> extracted release dist/ directory
```

Keep gateway tokens, model keys, runtime credentials, cookies from another
domain, and preview tokens out of nginx static config and browser code. Shared
run-idempotency storage remains an Agent runtime concern for multiple production
replicas.

## Verify

After nginx reload and Java gateway BFF deploy:

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

# Agent API BFF Contract

This contract defines the production bridge between the merchant portal and the
customer-support Agent.

## Production Chain

```text
Browser
-> same-origin /agent-api/**
-> Java clink-gateway
-> Nacos service customer-support-agent-gateway
```

The Java gateway is the authentication boundary. It validates the existing
B-end login session, derives tenant/merchant/person identity, removes
browser-supplied identity fields, and forwards the request to the internal
Agent service.

The Agent service is silent infrastructure:

- no public Ingress, public DNS, LoadBalancer, NodePort, or browser access;
- no Java-to-Agent HMAC secret;
- no timestamp, nonce, body hash, or replay store;
- no second login handshake.

## Browser Contract

Browser callers use only:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

The browser request body may include public assistant fields such as `message`,
`page_context`, and `conversation`. Browser-supplied `auth_context`,
`identity_scope`, `tenant_id`, `merchant_id`, and `person_id` are untrusted and
must be removed by the Java gateway.

The browser never receives model keys, AWS credentials, Agent internal
addresses, operator tokens, or backend identity headers.

## Java-to-Agent Contract

Java forwards to:

```text
POST customer-support-agent-gateway/agent-api/v1/assistant/query
POST customer-support-agent-gateway/agent-api/v1/assistant/query-stream
POST customer-support-agent-gateway/agent-api/v1/assistant/context-cards
```

Java adds only the backend-derived identity headers:

```text
X-Agent-BFF-Tenant-Id: <tenant_id>
X-Agent-BFF-Merchant-Id: <merchant_id>
X-Agent-BFF-Person-Id: <person_id>
X-Agent-BFF-Roles: <comma-joined roles, optional>
X-Agent-BFF-Scopes: <comma-joined scopes, optional>
```

`tenant`, `merchant`, and `person` are required. The Agent returns
`401 agent_api_bff_identity_required` when any required identity header is
missing.

The Agent normalizes these headers into `assistant.identity_scope.v1` with
`source="agent_api_bff_identity_headers"`. Runtime reads and writes continue to
use tenant + merchant + person isolation.

## Network Boundary

Identity headers are trusted only because the Agent port is internal and only
the Java gateway can reach it. The deployment must not expose port `19950`
directly to browsers, public ingress, third parties, or unrelated workloads.

If the network boundary cannot guarantee that, this simplified contract is not
valid and an authenticated service-to-service mechanism must be designed before
exposure.

## Runtime Storage

Production uses one DynamoDB runtime table:

```text
DYNAMODB_RUNTIME_TABLE=<environment runtime table>
AWS_REGION=<table region>
```

The runtime table stores runs, events, conversations, insights, and idempotency
records. Its primary key is string `pk` HASH + string `sk` RANGE. Tenant,
merchant, and person scope remain part of runtime record isolation.

There is no Agent BFF replay table.

## Java Configuration

Nacos `clink-gateway.yml` only needs:

```yaml
assistant:
  agent-api-bff:
    enabled: true
    upstreamTimeoutMs: 300000
```

The Java gateway resolves the fixed Nacos service name
`customer-support-agent-gateway`. TEST/UAT/PROD do not maintain separate Agent
URLs. A direct loopback URL is local-development-only.

## SSE

`query-stream` must remain true Server-Sent Events:

- Java forwards chunks without collecting the full response;
- ingress disables request/response buffering and caching;
- `X-Accel-Buffering: no` is preserved;
- the frontend receives `start`, `delta`, and `done` events.

## Public Projection

`/agent-api` returns only browser-safe fields. It does not return internal
context audit data, tool results, provider details, model fallback state,
confidence internals, DynamoDB details, or credentials.

## Validation

```bash
node --test services/gateway/test/gatewayAuth.test.mjs
node --test services/gateway/test/server.test.mjs
node scripts/verify-internal-agent-topology.mjs --json
node scripts/smoke-agent-api-bff.mjs
```

Java coverage after copying `integrations/java-gateway/files/` into
`clink-gateway`:

```bash
mvn -ntp -Dtest=AgentApiBffRequestPreparerTest,AgentApiBffIdentityResolverTest,AgentApiBffPropertiesTest,AgentApiBffControllerTest test
```

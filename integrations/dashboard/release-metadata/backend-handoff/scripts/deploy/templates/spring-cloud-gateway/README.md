# Spring Cloud Gateway Agent API Template

This folder is a production handoff template for the real B-end gateway. It is
not a standalone service and it does not contain secrets.

Goal:

```text
dashboard.clinkbill.dev browser
  -> POST /agent-api/v1/assistant/*
  -> Spring Cloud Gateway / B-end backend
  -> trusted backend identity headers
  -> assistant gateway
```

## Route Shape

The dashboard must keep browser requests same-origin:

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

Spring Cloud Gateway should route those paths to the assistant gateway host.
The upstream assistant gateway still receives `/agent-api/v1/assistant/*`.

Example route shape:

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: clink-assistant-agent-api
          uri: ${ASSISTANT_GATEWAY_BASE_URL}
          predicates:
            - Path=/agent-api/v1/assistant/query,/agent-api/v1/assistant/query-stream,/agent-api/v1/assistant/context-cards
            - Method=POST
```

`ASSISTANT_GATEWAY_BASE_URL` is a backend runtime value such as the assistant
gateway service URL. It is not a browser URL and not a product dashboard URL.

The filter rejects request bodies larger than 64 KiB with `413` before parsing
JSON. Successful `query-stream` responses must remain unbuffered SSE.

## Required Adaptation

`AssistantAgentApiGatewayFilter.java` is a template. Before production use, the
B-end team must adapt:

- `AssistantIdentityResolver` to the real merchant-console login/session model;
- route registration to the real Spring Cloud Gateway app;
- private service routing so browsers cannot call the assistant gateway directly;
- shared run-idempotency config on the assistant gateway side before running
  multiple production replicas.

The identity resolver must derive:

```text
tenant_id   = authenticated tenant
merchant_id = current merchant/store
person_id   = current backend login person
```

Do not read these values from browser JSON fields such as `identity_scope`,
`auth_context`, `tenant_id`, `merchant_id`, or `person_id`.

## Trusted Identity Contract

After validating the existing dashboard login state and recursively removing
browser-supplied identity fields, the Java BFF forwards only:

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
X-Agent-BFF-Roles
X-Agent-BFF-Scopes
```

The browser cannot set or override these headers. The assistant gateway must be
reachable only from trusted internal services such as `clink-gateway`, not from
the public dashboard ingress.

## Assistant Gateway Runtime

Production replicas may still use shared tracked-run storage for conversations,
events, and idempotency. That runtime storage is independent from the
Java-to-Agent identity forwarding contract.

## Browser Boundary

Do not expose gateway tokens, deployment tokens, model keys, runtime
credentials, cookies from another domain, preview tokens, or operator tokens to
browser code, Vite env, static nginx config, logs, URLs, or screenshots.

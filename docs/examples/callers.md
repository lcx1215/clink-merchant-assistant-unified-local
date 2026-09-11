# Caller Examples

All callers use the same HTTP JSON contract. These examples are intentionally dependency-light.

## Capability Discovery

```sh
curl -s http://localhost:8787/v1/assistant/capabilities
curl -s http://localhost:8787/openapi.json
```

Use capabilities to inspect invocation modes, runtime ports, extension points,
safe context rules, knowledge-source plans, and portability. Use OpenAPI to
generate typed clients and validate exact request/response shapes.

## TypeScript Frontend

```ts
const answer = await assistantClient.query({
  request_id: crypto.randomUUID(),
  caller: "clinkbill-admin-web",
  user: { email: operatorEmail },
  page_context: {
    title: document.title,
    product_area: "billing",
    entity_type: "customer",
    entity_id: customerId,
    visible_text: pageSummary
  },
  message
});

if (answer.needs_handoff) {
  // render handoff state
}
```

## Python QA / Experiment

```py
import requests

payload = {
    "caller": "qa-regression",
    "experiment": {"name": "billing-rag", "variant": "baseline"},
    "user": {"email": "customer@example.com"},
    "page_context": {
        "title": "Payment detail",
        "product_area": "billing",
        "visible_text": "Payment failed due to card decline",
    },
    "message": "支付失败怎么办？",
}

res = requests.post(
    "http://localhost:8787/v1/assistant/runs",
    headers={
        "Idempotency-Key": "qa-case-001",
        "X-Agent-Gateway-Token": "dev-local-gateway-token",
    },
    json=payload,
    timeout=30,
)
run = res.json()["run"]
assert run["status"] == "succeeded"
assert run["result"]["mode"] in ["answer", "handoff_suggested", "handoff_created"]
```

## Java Backend

```java
// Use any HTTP client. Generate a typed client from /openapi.json when possible.
// Required behavior: send JSON, set Idempotency-Key for retryable jobs,
// send Authorization: Bearer <token> or X-Agent-Gateway-Token,
// and branch on mode / needs_handoff instead of natural-language reply text.
```

## Workflow System / Internal Small Agent

Call `/v1/assistant/query` for one-step answers.

Call `/v1/assistant/runs` when the step may be retried, audited, or evaluated.

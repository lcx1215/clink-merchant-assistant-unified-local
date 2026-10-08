# Caller Examples

All clients use the same HTTP JSON contract. These examples contain no host
credentials or product-specific assumptions.

## TypeScript client

```ts
const answer = await assistantClient.query({
  request_id: crypto.randomUUID(),
  caller: "sample-web-app",
  page_context: {
    title: document.title,
    product_area: "profile",
    entity_type: "account",
    entity_id: currentAccountId,
    visible_text: pageSummary
  },
  message: "Where can I update my profile?"
});

if (answer.needs_handoff) {
  // Render the host application's configured support path.
}
```

## Python QA client

```py
import requests

payload = {
    "caller": "qa-regression",
    "experiment": {"name": "support-answer-quality", "variant": "baseline"},
    "page_context": {
        "title": "Profile settings",
        "product_area": "profile",
        "visible_text": "Name and contact preferences",
    },
    "message": "How do I update my contact preferences?",
}

response = requests.post(
    "http://localhost:8787/v1/assistant/query",
    json=payload,
    timeout=30,
)
response.raise_for_status()
answer = response.json()
```

## Backend and workflow callers

Use `/v1/assistant/query` for synchronous answers. The runtime run store is an
internal adapter, not a public HTTP endpoint. Generate typed clients from the
shipped [OpenAPI contract](../api/openapi.json). Authenticate through the host
gateway and never accept identity claims from a browser as authorization.

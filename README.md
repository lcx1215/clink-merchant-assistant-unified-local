# Customer Support Agent

**One support runtime. Your model. Your knowledge. Any product surface.**

A self-hostable customer-support agent with a stable HTTP API, grounded answers, citations, conversation memory, and explicit safety boundaries. Connect an LLM, point it at your support knowledge, then integrate the same API into a site, app, or support console.

## Run locally

Requires Node.js 20.19 or newer.

```sh
npm ci --ignore-scripts
npm run verify:full-local
APP_ROOT="$PWD" ./deploy/start.sh local
```

In another terminal, start the zero-dependency web demo:

```sh
node integrations/web-widget/serve.mjs
```

Open <http://127.0.0.1:5173>. The demo and Agent bind to loopback; local conversations live in process memory and reset when the Agent restarts.

The local profile stays offline without a model endpoint. Add `LLM_BASE_URL` or `ANTHROPIC_BASE_URL` to auto-select that adapter; set `AGENT_MODEL_PROVIDER` explicitly if both are configured.

## Connect your stack

The minimum production inputs are an OpenAI-compatible model endpoint, its secret key, and a knowledge JSON file:

```dotenv
AGENT_MODEL_PROVIDER=openai-compatible
LLM_BASE_URL=https://model.example.com/v1
LLM_API_KEY=<inject at runtime>
LLM_MODEL=your-model
KNOWLEDGE_PATH=/path/to/support-knowledge.json
```

Use `documents: [{ "title": "Returns policy", "visibility": "customer", "content": "…", "url": "https://help.example.com/returns" }]`. `content` is required; `id`, `title`, and `url` are optional. Only documents marked `visibility: "customer"`/`"public"` or `customer_visible: true` enter customer-facing model context; citations additionally require a valid public HTTPS URL. Add knowledge files with `KNOWLEDGE_ADDITIONAL_PATHS`; the bundled example is not an organization's policy.

The model drafts an answer; the backend owns identity, authorization, safety decisions, citation validation, and the final response contract. The default runtime store is process memory, including on self-hosted profiles; opt into DynamoDB with an explicit `DYNAMODB_RETENTION_DAYS`, a table configured for TTL on `expires_at`, `DYNAMODB_RUNTIME_TABLE`, and `DYNAMODB_REGION`. Production identity and business-data tools remain host-owned adapters.

## API

Base path: `/v1`

```text
POST /v1/assistant/query
POST /v1/assistant/query-stream
POST /v1/assistant/context-cards
GET  /v1/assistant/conversations
GET  /v1/assistant/conversations/:conversationId
```

The browser demo uses `POST /v1/assistant/query`. Any frontend can use the same versioned API; the host application must authenticate users and pass trusted identity through its server-side gateway. Never trust tenant or user identity supplied by an unauthenticated browser.

Typed-client contract: [OpenAPI 3.1](docs/api/openapi.json). It is a shipped repository artifact; the server does not expose an `/openapi.json` route.

Production `/health` and `/readyz` also verify the identity adapter. A custom resolver must expose a bounded `assertReady()` method; the built-in HTTP resolver uses `IDENTITY_PROVIDER_HEALTH_PATH` for an unauthenticated health request. Per-request identity resolution still uses the caller's authenticated session.

## Verify

```sh
npm test
npm run verify:full-local
npm run verify:internal
bash scripts/check-portable.sh
```

See [deployment notes](deploy/DEPLOY.md), [the generic knowledge template](knowledge/README.md), and [the web widget](integrations/web-widget/README.md).

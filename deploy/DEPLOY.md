# Deployment

## Local demo

From the repository root:

```sh
npm ci --ignore-scripts
APP_ROOT="$PWD" ./deploy/start.sh local
```

The Agent listens on port `19950`. In a second terminal, run `node integrations/web-widget/serve.mjs` and open `http://127.0.0.1:5173`. Both processes bind to loopback. The local model and example knowledge are for evaluation only; conversations are held in process memory.

## Self-hosted runtime

1. Provide an OpenAI-compatible model endpoint and inject `LLM_API_KEY` through your secret manager.
2. Mount a reviewed knowledge JSON file and set `KNOWLEDGE_PATH`; knowledge retrieval is enabled by default.
3. Run `npm ci --omit=dev --ignore-scripts`, then `npm start`.
4. Put the Agent behind your authenticated application gateway. The host must resolve the user and attach trusted identity server-side; do not expose the Agent publicly without an authentication and authorization boundary.
5. Configure durable conversation storage only if required. The default store is process memory. To enable DynamoDB, explicitly set `ASSISTANT_RUNTIME_STORE=dynamodb`, `DYNAMODB_RUNTIME_TABLE`, `DYNAMODB_REGION`, and the approved positive `DYNAMODB_RETENTION_DAYS` (1-36500). Enable table TTL on `expires_at`:

   ```sh
   aws dynamodb update-time-to-live \
     --table-name "$DYNAMODB_RUNTIME_TABLE" \
     --time-to-live-specification 'Enabled=true,AttributeName=expires_at'
   ```

   Readiness requires that exact TTL attribute to be active (`ENABLED`); the runtime role also needs `dynamodb:DescribeTimeToLive`. Runtime rows use numeric Unix expiry timestamps. DynamoDB deletes expired rows asynchronously, not at the exact expiry second.
6. Before using an existing table, run `node scripts/backfill-dynamodb-retention.mjs --apply` with the same table, region, and retention setting. This assigns expiry to legacy customer records that predate the TTL attribute; rows without `expires_at` otherwise never expire automatically. The migration role needs table scan and update permission. Run without `--apply` first to review the count-only dry run.

Optional adapters for identity, persistence, service discovery, business data, and observability are host-owned. None is required to run the local package. Do not enable an adapter until its credentials, permissions, retention, and failure behavior have been reviewed.

Container images intentionally exclude tracked deploy/env/*.env profiles. Set ENV_NAME and inject the selected runtime settings and secrets through the deployment platform; do not copy profile templates or credentials into the image.

## Network and secrets

- Keep API keys and provider credentials out of source, browser code, logs, and knowledge files.
- Use HTTPS for remote Nacos and DynamoDB endpoints; plain HTTP is accepted only for loopback development endpoints.
- Restrict the Agent listener to the trusted gateway and health probes.
- Validate TLS, request size, timeouts, rate limits, identity scope, and citation policy at the deployment boundary.
- Never treat the demo identity or bundled example knowledge as production configuration.

# Bundled customer-support dashboard

This directory is the frontend half of the unified customer-support Agent delivery tree. It is imported from the customer-support UI baseline without its Git metadata, generated dependencies, or build output. The source is usable from this tree; it does not need a separate checkout or company `.env` file.

## Local full profile

Start the backend from the repository root:

```sh
APP_ROOT="$PWD" ./deploy/start.sh local
```

Then install and start the bundled dashboard in another terminal:

```sh
cd integrations/dashboard/merchant-portal
pnpm install --frozen-lockfile
pnpm --filter @vben/web-antd dev -- --host 127.0.0.1
```

The Vite development proxy sends `/prod-api/customer-support-agent/**` and `/platform/customer-support-agent/enabled` to `http://127.0.0.1:19950`. The local profile uses a deterministic scoped demo identity, the local bundled-knowledge model adapter, bundled Clink knowledge, and an in-memory runtime store. No company login, remote model, AWS, DynamoDB, Nacos, or external knowledge mount is needed. Because the runtime is process-local, restarting the Agent clears local conversations and other runtime records.

Full frontend checks from this directory:

```sh
NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @vben/web-antd typecheck
pnpm run build --filter=@vben/web-antd -- --mode production
```

The production adapter boundary remains intact: test, UAT, and production profiles continue to use company identity, approved model configuration, DynamoDB, and Nacos only when those environment inputs are explicitly supplied.

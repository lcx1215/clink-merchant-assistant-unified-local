# Clink Customer Support Agent

> 给商户一个真正能用的客服 Agent：懂上下文，守边界，能落地。

`clink-merchant-assistant-unified-local` 是 Clink 商户客服 Agent 的完整本地交付包：后端、商户后台、知识库、启动脚本和验证链路，一套带走。

## Why it matters

- **Local-first**：`local-full` 开箱即用，不依赖登录、AWS、DynamoDB、Nacos、远程模型或 Secret。
- **Knowledge-grounded**：内置 `local-knowledge` 模型适配器，基于随包知识回答并保留公开引用。
- **Production-minded**：授权、租户隔离、幂等、结构化输出、执行边界和 SSE 终态校验都在后端闭环。
- **No fake confidence**：不会冒充执行退款、支付、部署或生产变更；不确定，就把问题交给支持。

## Run it

```bash
npm ci --ignore-scripts
npm run verify:full-local
APP_ROOT="$PWD" ./deploy/start.sh local
```

另开终端启动商户后台：

```bash
cd integrations/dashboard/merchant-portal
pnpm install --frozen-lockfile
pnpm --filter @vben/web-antd dev -- --host 127.0.0.1
```

打开 <http://127.0.0.1:5173>。

## Contract

```text
Dashboard → /prod-api/customer-support-agent/** → Agent:19950
```

```text
POST /prod-api/customer-support-agent/v1/assistant/context-cards
POST /prod-api/customer-support-agent/v1/assistant/query
POST /prod-api/customer-support-agent/v1/assistant/query-stream
GET  /prod-api/customer-support-agent/v1/assistant/conversations
GET  /prod-api/customer-support-agent/v1/assistant/conversations/:conversationId
```

本地会话保存在进程内，重启即清空；生产环境才启用平台注入的身份、持久化、服务发现和模型配置。

## Verify

```bash
npm test
npm run verify:full-local
npm run verify:internal

cd integrations/dashboard/merchant-portal
NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @vben/web-antd typecheck
pnpm run build --filter=@vben/web-antd -- --mode production
```

## Layout

```text
services/gateway/                         Agent 后端
integrations/dashboard/merchant-portal/   商户后台
knowledge/                                官方文档与支持知识
deploy/start.sh                           启动入口
scripts/                                  验证与评估
```

生产部署必须由平台显式提供身份、权限、持久化、服务发现和模型配置。

**Local-first. Contract-driven. Support-ready.**

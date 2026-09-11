# 客服 Agent 接入协议（B 端前后端）

这份文档是客服 Agent 接入真实 `dashboard.clinkbill.dev` 的主入口。
它描述的是 B 端前端、B 端后端/网关、assistant gateway 之间的协议，
不是“浏览器直接接 agent gateway”的协议。

产品入口固定为：

```text
https://dashboard.clinkbill.dev/
```

## 一句话边界

客服 Agent 长期维护两件事：

- 独立 agent 大脑：回答、知识、模型、上下文卡片、渠道适配。
- 稳定同源协议：`/agent-api/v1/assistant/query`、
  `/agent-api/v1/assistant/context-cards`，以及需要流式体验时的
  `/agent-api/v1/assistant/query-stream`。

B 端团队长期维护三件事：

- B 端前端在现有 dashboard 内展示入口，并调用同源 `/agent-api`。
- B 端后端或 session-aware gateway 从现有登录态派生身份。
- B 端后端或 gateway 转发可信 tenant、merchant、person，并保证
  `/agent-api` 在 SPA fallback 之前返回 JSON。

## 什么是 agent 本体，什么该进 merchant-portal-refactor

如果按系统归属拆，客服 Agent 本体是独立大脑，不是 dashboard 前端：

```text
services/gateway/
knowledge/
config/agents/
docs/contracts/
```

这部分负责回答、检索、模型适配、事件/运行存储、安全边界和 gateway API。
它适合在 agent runtime 仓或独立服务里长期维护。

`merchant-portal-refactor` 是 dashboard 前端/发布仓。往这个仓推送时，推荐范围是：

```text
apps/web-antd/src/api/assistant-support.ts
apps/web-antd/src/components/assistant-support/
apps/web-antd/src/layouts/basic.vue
apps/web-antd/src/layouts/auth.vue
apps/web-antd/src/locales/langs/*/assistantSupport.json
docs/customer-support-agent-integration-protocol.zh-CN.md
docs/dashboard-assistant-*.md
scripts/deploy/verify-dashboard-assistant-*.mjs
scripts/deploy/templates/* （B 端/运维参考模板）
```

也就是说：这次进 `merchant-portal-refactor` 的主线应该是 dashboard 接入、协议、
验证和 B 端交付材料；不要把独立 agent 大脑当成前端仓的长期维护负担。
`services/gateway` 可以作为 release/handoff 依赖或独立 runtime 继续部署，但不应
因为前端 MR 被误认为属于前端团队维护。

## 三层调用链

```text
B 端前端（dashboard.clinkbill.dev）
  -> same-origin POST /agent-api/v1/assistant/*
  -> B 端后端 / session-aware gateway
  -> trusted tenant / merchant / person headers
  -> assistant gateway / independent agent brain
```

浏览器只发业务问题和安全页面摘要。浏览器不负责身份可信，不设置后端可信身份头，
也不直接暴露 gateway token、model key、runtime 凭证、deployment token、预览
token 或跨域 cookie。

## 接口 1：提问

B 端前端请求同源接口：

```http
POST /agent-api/v1/assistant/query
Content-Type: application/json
Accept: application/json
```

请求体：

```json
{
  "caller": "clinkbill-web-antd",
  "request_id": "ask_xxx",
  "message": "这个页面在说什么？",
  "page_context": {
    "url": "/transactions",
    "title": "Transactions",
    "product_area": "Transactions",
    "entity_type": "transaction",
    "visible_section": "Transactions:/transactions",
    "visible_text": "Transactions | 最近交易列表",
    "scroll_percent": 0,
    "safe_metadata": {
      "app": "web-antd",
      "environment": "default",
      "has_merchant": true,
      "locale": "zh-CN",
      "route_name": "Transactions",
      "route_pattern": "/transactions"
    }
  },
  "conversation": {
    "conversation_id": "support_session_xxx",
    "session_id": "support_session_xxx",
    "preferred_language": "zh-CN"
  }
}
```

成功响应核心字段：

```json
{
  "schema_version": "assistant.query.v1",
  "reply": "回答文本",
  "sources": [
    {
      "title": "ClinkBill docs",
      "url": "https://docs.clinkbill.com/..."
    }
  ],
  "request_id": "ask_xxx"
}
```

前端只需要渲染 `reply`、可选 `sources`、可选 `handoff`。不要把
`confidence`、内部审计字段、provider、模型、数据库、身份范围展示给商户。

## 接口 2：页面推荐卡片

这个接口是可选的，用于根据当前页面给出建议问题。

```http
POST /agent-api/v1/assistant/context-cards
Content-Type: application/json
Accept: application/json
```

请求体：

```json
{
  "caller": "clinkbill-web-antd",
  "request_id": "cards_xxx",
  "limit": 4,
  "page_context": {
    "url": "/developers/webhooks",
    "title": "Webhooks",
    "product_area": "Developers",
    "visible_section": "Developer:Webhooks"
  },
  "conversation": {
    "conversation_id": "support_session_xxx",
    "preferred_language": "zh-CN"
  }
}
```

成功响应：

```json
{
  "schema_version": "assistant.context_cards.v1",
  "cards": [
    {
      "id": "webhook_setup",
      "label": "Webhook",
      "question": "Webhook 应该怎么配置？",
      "priority": 10
    }
  ],
  "request_id": "cards_xxx"
}
```

## page_context 只做回答质量，不做权限

`page_context` 是前端给 agent 的安全页面摘要，用来提升回答和推荐卡片质量。
它不能授予权限，也不能替代 B 端身份。

允许：

- 当前 route、页面标题、模块名、产品区、可见区域摘要。
- 当前语言、环境、是否已选择 merchant 等非敏感状态。
- 已脱敏、长度受限的页面可见文本。

禁止：

- cookie、token、authorization header、API key、OTP、密码。
- 原始客户记录、证件、银行卡号、完整 card number、CVV。
- 原始 webhook body、原始支付请求、隐藏表单数据。
- `tenant_id`、`merchant_id`、`person_id`、`auth_context`、`identity_scope`
  这类试图影响权限的字段。

即使浏览器发了这些身份字段，B 端 BFF 也必须 strip，并用后端登录态派生值覆盖
可信身份头。

## B 端后端 / Gateway 必须做的事

B 端同事接入时，真正的生产边界在这里。

1. 在 SPA fallback 之前注册三条 assistant 路由：

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

2. 从现有 merchant-console 登录态派生身份：

```text
tenant -> merchant/store -> backend login person -> assistant.session.v1
```

3. 丢弃浏览器传来的身份字段和后端专用头：

```text
auth_context
identity_scope
tenant_id
merchant_id
person_id
X-Agent-Gateway-Token
X-Agent-BFF-*
```

4. 转发到 assistant gateway 时只增加后端可信身份头：

```text
X-Agent-BFF-Tenant-Id: <tenant_id>
X-Agent-BFF-Merchant-Id: <merchant_id>
X-Agent-BFF-Person-Id: <person_id>
```

`query-stream` 成功响应必须按 SSE chunk 透传，不能在 gateway 或 nginx 里
buffer 成完整字符串。

5. assistant gateway 必须只通过公司内网 Service/DNS 对受信后端开放，不能从
dashboard 公网入口或浏览器直连。多副本生产仍应使用共享 run idempotency
store，不能只靠本机 JSONL 或单机 SQLite。

## 错误响应

`/agent-api` 无论成功还是失败都不能返回 SPA HTML。`query` 和
`context-cards` 成功/错误都返回 JSON；`query-stream` 成功时返回
`text/event-stream`，未登录或拒绝时可以返回 401/403 JSON。返回
`index.html`、HTML、404、405、501、非法 JSON、5xx 或超时都是部署失败。

标准错误结构至少包含：

```json
{
  "error": {
    "code": "assistant_session_required",
    "message": "Assistant session is required."
  }
}
```

## 团队责任表

| 范围 | Owner | 需要交付 |
| --- | --- | --- |
| Agent 大脑 | Agent lane | `/v1/assistant/*` 能回答、检索知识、生成 context cards |
| B 端前端 | Frontend owner | dashboard 内展示入口，调用同源 `/agent-api`，只传安全 `page_context` |
| B 端后端 / Gateway | B-end owner | 登录态派生身份、strip 浏览器身份、覆盖可信三头、JSON-before-SPA 路由 |
| Assistant gateway runtime | Agent runtime owner | 内网服务边界、身份隔离、共享 run idempotency store |
| 发布 / 运维 | Release owner | 发布 dashboard bundle，配置 `/agent-api` 路由顺序，整体回滚 |

## 参考实现和模板怎么用

这些文件是给对应团队的参考实现，不是要求前端或 agent lane 长期背所有职责：

- `apps/web-antd/src/api/assistant-support.ts`：B 端前端调用示例。
- `apps/web-antd/src/components/assistant-support/`：dashboard UI 接入示例。
- `external/clink-gateway`：生产 Java gateway BFF，负责真实登录态、身份派生、
  可信身份头覆盖和 `/query-stream` SSE 透传。
- `scripts/deploy/assistant-agent-bff.mjs`：Node BFF 本地 smoke、预览或迁移
  fallback 实现，不是 `dashboard.clinkbill.dev` 的生产必经层。
- `scripts/deploy/assistant-session-resolver.mjs`：Node host 注入已认证身份的可选适配器。
- `scripts/deploy/templates/spring-cloud-gateway/`：Spring Cloud Gateway 参考模板。
- `scripts/deploy/templates/nginx-dashboard-assistant/`：nginx 只做路由顺序和反代模板；
  纯静态 nginx 不能派生身份；`query-stream` 必须关 nginx proxy buffering。

## 后端配置怎么交付给同事

仓库只提交 `.env.example`，里面只有变量名、非密默认值和空值。真实值不要进入
GitLab、MR、release 包、聊天记录或截图。

给同事“拉下来直接能配好”的安全做法：

1. 让同事从仓库复制模板：

```bash
cp .env.example .env.production.local
```

2. 你或有权限的人把真实值填进 `.env.production.local`，这个文件已被
   `.gitignore` 排除，不应提交。
3. 生产部署时，把后端 runtime 的真实值填到 GitLab CI variables、secret
   manager、K8s Secret 或配置中心。

dashboard handoff 只要求这些非浏览器配置：

```text
assistant.agent-api-bff.enabled
assistant.agent-api-bff.upstreamBaseUrl
assistant.agent-api-bff.upstreamTimeoutMs
DYNAMODB_RUNTIME_TABLE
AWS_REGION or DYNAMODB_REGION
```

前三项属于 Java BFF 路由配置；runtime 表和 region 属于 Agent 多副本持久化。
这些配置都不能进入 Vite env 或浏览器可见配置。

## 最小验收命令

本地交付包检查：

```bash
pnpm run verify:dashboard-assistant-backend
pnpm run verify:dashboard-assistant-release-package
pnpm run smoke:dashboard-assistant-release-local
```

上线后检查：

需要成功响应时，从受控测试环境注入
`DASHBOARD_ASSISTANT_AGENT_API_AUTHORIZATION`、`DASHBOARD_ASSISTANT_AGENT_API_COOKIE`、
`DASHBOARD_ASSISTANT_AGENT_API_CLIENT_ID` 或 `DASHBOARD_ASSISTANT_AGENT_API_SA_TOKEN`，
并追加 `--require-success`。验证器不会把登录值写入报告。

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs --base https://dashboard.clinkbill.dev --require-success
node scripts/deploy/verify-dashboard-assistant-release.mjs --live https://dashboard.clinkbill.dev
```

只有这些检查在真实 `https://dashboard.clinkbill.dev/` 通过，才能说 dashboard
客服 Agent 已生产部署完成。Agent gateway 健康不等于产品 URL 已上线。

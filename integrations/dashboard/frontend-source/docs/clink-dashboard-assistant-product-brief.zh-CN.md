# Clink B 端客服 Agent 产品说明

日期：2026-07-09

读者：产品、业务、客服、前后端负责人

这份文档只说明真实 Clink B 端的接入方式：客服 Agent 能不能接入真实公司数据、第一版应该承诺什么、需要哪些 URL、接口和后端配置。

注意：本文会把 URL、接口路径、配置项名称和密钥项名称写清楚，但不写真实密钥值。真实密钥值只能放在后端配置中心、secret manager、Nacos、CI/CD secret 或运维密钥系统里，不能固化到产品文档或前端代码里。

## 一句话结论

可以接上真实 Clink B 端，也可以让 Agent 使用真实公司数据；前提是 Agent 必须走真实 B 端登录态、权限体系和后端业务接口。

最稳的产品形态是：

```text
真实 Clink B 端 dashboard
  -> 浏览器同源调用 /agent-api
  -> B 端后端 / clink-gateway 判断登录用户
  -> 服务端覆盖可信 tenant / merchant / person 头
  -> 内网客服 Agent gateway
  -> Agent 返回页面指导、接入支持、上下文卡片和可选流式回答
```

产品上可以这样理解：

- B 端页面原本能展示什么真实数据，Agent 才有机会在授权后读取或解释什么数据。
- Agent 不绕过登录、不绕过商户权限、不直接连生产数据库。
- 第一版可以先做页面级和接入级客服，不强依赖私密业务数据查询。
- 如果要让 Agent 查交易、余额、订阅、客户等真实账号数据，需要后端增加只读工具、权限校验、审计和脱敏。

## 真实数据从哪里来

真实数据不来自前端仓库，也不来自 Agent 自己。

真实数据只来自三类后端能力：

1. 真实 B 端登录态
   已登录用户进入 dashboard 后，B 端后端能知道这个用户是谁、属于哪个商户、有什么权限。

2. 真实 B 端业务 API
   例如 `/prod-api` 下的余额、交易、订阅、客户、统计等接口。

3. Agent 专用只读工具
   如果产品要求 Agent 在对话里查询某笔交易或某个余额，需要后端提供明确的只读工具接口，并且每次调用都按当前登录用户做权限判断。

所以产品结论是：

```text
能接真实公司数据 = 能
必要前提 = 真实登录态 + 真实业务后端 + 权限校验
不能承诺 = Agent 绕过权限直接查库
```

## 关于 handleBusinessProxyRequest 的产品结论

`handleBusinessProxyRequest` 可以把前端业务请求转发到真实 B 端业务 API，因此技术上可以接上真实公司数据接口。

它能做：

- 转发 `/prod-api/...` 请求到真实 B 端后端。
- 保留必要请求头和 cookie。
- 处理后端响应和同源返回。
- 在真实登录态成立时，让页面拿到真实业务 API 返回的数据。

它不能做：

- 不能绕过登录。
- 不能生成商户权限。
- 不能直接读取公司数据库。
- 不能替代正式 B 端后端的权限判断。
- 不能让 Agent 自动拥有查询私密商户数据的能力。

产品上不要把它描述成最终架构。它更适合作为过渡接入能力：在正式 B 端后端完成 `/agent-api` 前，帮助验证业务请求能否打到真实后端。

最终产品架构仍然应该是：真实 B 端页面 + 真实 B 端后端 `/agent-api` + Agent gateway。

## 第一版产品能力

第一版建议定位为“B 端内置客服助手”，覆盖页面指导和接入支持。

可以承诺：

- 用户在 B 端页面里直接向 Agent 提问。
- Agent 知道当前页面，例如 Analytics、Developers、Quickstart、Transactions、Balances、Products。
- Agent 可以解释当前页面字段、按钮、流程和下一步操作。
- Agent 可以回答开发者接入问题，例如 Checkout Session、API key、Webhook、SDK、CLI。
- Agent 可以根据当前页面推荐下一步问题。
- 已登录 B 端用户都可以使用基础客服能力。
- Agent 对话走同源 `/agent-api`，前端不接触模型 key、runtime 凭据或 gateway token。

第一版不要承诺：

- 不承诺直接查询某个商户真实余额。
- 不承诺直接查询某笔真实交易。
- 不承诺执行退款、改订阅、改费率、改配置。
- 不承诺绕过 B 端权限体系。
- 不承诺任何浏览器传入的 merchantId、tenantId、personId 可以被信任。

## 真实账号数据能力怎么加

如果产品要进入第二阶段，让 Agent 能回答“我这笔交易为什么失败”“我的余额为什么没到账”这类问题，需要增加后端工具能力。

建议边界：

- 只读优先：先允许查询，不允许修改。
- 当前用户授权：每次工具调用都基于真实 B 端 session 判断权限。
- 最小字段：只返回回答问题所需字段。
- 脱敏：邮箱、手机号、卡号、钱包地址等敏感信息按规则脱敏。
- 审计：记录谁在什么时间通过 Agent 查询了什么对象。
- 可回放：保留工具调用 id、request id、trace id，便于排查。
- 人工升级：高风险问题转人工客服或后台工单。

## B 端接入链路

### 浏览器侧

浏览器只调用同源接口：

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

浏览器不能持有：

- Agent gateway token
- 模型 API key
- 数据库 token
- 生产 cookie 明文
- 可伪造的商户身份字段

### B 端后端侧

B 端后端负责：

- 判断当前用户是否已登录。
- 从 session 派生 tenantId、merchantId、personId、role、permission。
- 丢弃浏览器请求体里伪造的身份字段。
- 覆盖服务端可信 `X-Agent-BFF-Tenant-Id`、`Merchant-Id`、`Person-Id`。
- 设置超时、请求体大小限制、错误码和日志。
- 按产品决策支持同步回答或流式回答。

### Agent gateway 侧

Agent gateway 负责：

- 只接受公司内网受信后端路由的请求。
- 按当前身份隔离上下文。
- 调模型、知识库、页面上下文和后端工具。
- 返回回答、证据、建议问题和可操作下一步。

## 流式回答

流式回答是体验增强，不是第一版上线的硬前提。

产品选择：

- 如果第一版要求 ChatGPT 式逐字输出，B 端后端必须支持 `/query-stream` 的流式透传，并完成线上验证。
- 如果第一版更重视上线速度，可以先用 `/query` 返回完整 JSON 回答，后续再打开 `/query-stream`。

需要注意：流式透传必须由真实 B 端后端支持，不能只在前端模拟。
当前 Java `clink-gateway` 本地已经支持 `/query-stream` SSE 透传；生产是否可用
取决于 `/agent-api` 路由、Agent 内网访问边界和 nginx/入口层是否关闭 SSE 缓冲。

## URL 清单

### Clink 产品与业务接口

| 用途 | URL |
| --- | --- |
| 真实 B 端生产入口 | `https://dashboard.clinkbill.dev/` |
| 真实 B 端业务 API 前缀 | `https://dashboard.clinkbill.dev/prod-api` |
| 真实 B 端前端配置 | `https://dashboard.clinkbill.dev/_app.config.js` |
| Clink 文档站 | `https://docs.clinkbill.com` |
| Clink UAT API 示例域名 | `https://uat-api.clinkbill.com` |

### Agent 服务

| 用途 | URL |
| --- | --- |
| Agent gateway 服务地址 | `<company internal Agent gateway service>/` |
| Agent health check | `<company internal Agent gateway service>/health` |
| Feishu 事件回调 | `<company internal Agent gateway service>/v1/integrations/feishu/events` |
| Feishu Open API | `https://open.feishu.cn/open-apis` |

## 配置项和密钥项清单

产品侧需要知道“有哪些项必须配置好”，但不需要也不应该知道密钥值。

### B 端接 Agent 必需

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| `assistant.agent-api-bff.enabled` | 打开 B 端后端的 `/agent-api` | B 端后端 / gateway |
| `assistant.agent-api-bff.upstreamBaseUrl` | Agent gateway 地址，例如 `<company internal Agent gateway service>` | B 端后端 / gateway |
| `assistant.agent-api-bff.upstreamTimeoutMs` | Agent 请求超时 | B 端后端 |
| `assistant.agent-api-bff.maxBodyBytes` | 请求体大小限制 | B 端后端 |

### Agent gateway 必需

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| Internal Service/DNS | 仅允许受信后端访问 Agent | Agent gateway / 运维 |
| NetworkPolicy / ingress rule | 阻止浏览器和 dashboard 公网入口直连 | Agent gateway / 运维 |

### 模型相关

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| `LLM_BASE_URL` | 模型服务地址，例如 `<company private/self-hosted model gateway>` | Agent owner |
| `LLM_API_STYLE` | 模型接口风格，例如 `responses` | Agent owner |
| `LLM_MODEL` | 模型名，例如 `<company-approved-model-name>` | Agent owner |
| `LLM_API_KEY` | 模型 API key | 后端 secret |
| `ANTHROPIC_BASE_URL` | Anthropic-compatible 模型服务地址 | Agent owner |
| `ANTHROPIC_MODEL` | Anthropic-compatible 模型名 | Agent owner |
| `ANTHROPIC_API_KEY` | Anthropic-compatible key，如需要 | 后端 secret |

### Feishu 相关

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| `FEISHU_WEBHOOK_VERIFICATION_TOKEN` | 验证飞书事件回调 | 运维 / Feishu app owner |
| `FEISHU_APP_ID` | 飞书应用 id | Feishu app owner |
| `FEISHU_APP_SECRET` | 飞书应用 secret | Feishu app owner |
| `FEISHU_SEND_ENABLED` | 是否允许真实发送回复 | 产品 / 运维 |
| `FEISHU_API_BASE_URL` | Feishu Open API 地址 | 运维 |

### 数据存储相关

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| `DYNAMODB_RUNTIME_TABLE` | 多实例运行记录/事件/会话/幂等存储 | Agent owner |
| `AWS_REGION` / `DYNAMODB_REGION` | DynamoDB region | 运维 |
| `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` / `AWS_SESSION_TOKEN` | 不使用 IAM/workload identity 时的 AWS 凭据 | 运维 secret |

### 业务 API 代理相关

| 配置项 | 用途 | 归属 |
| --- | --- | --- |
| `CLINK_API_PROXY_ENABLED` | 是否启用 `/prod-api` 业务 API 代理 | BFF owner |
| `CLINK_API_BASE_URL` | 真实 B 端业务 API 基址，例如 `https://dashboard.clinkbill.dev` | BFF owner |
| `CLINK_API_PROXY_PREFIXES` | 代理路径，通常 `/prod-api` | BFF owner |
| `CLINK_API_PROXY_TIMEOUT_MS` | 代理超时 | BFF owner |
| `CLINK_API_PROXY_MAX_BODY_BYTES` | 代理请求体大小限制 | BFF owner |
| `CLINK_API_INSECURE_COOKIE_REWRITE` | 非生产环境 cookie 改写开关 | BFF owner |

## 推荐产品口径

可以说：

> Clink B 端客服 Agent 可以嵌入真实商户后台。它通过同源 `/agent-api` 和 B 端后端登录态为已登录用户提供页面级客服、开发者接入支持和下一步引导。第一版可以不读取私密业务数据；如果要查询真实交易、余额、订阅等账号数据，需要增加后端只读工具、权限校验、审计和脱敏。

不要说：

> Agent 可以直接查所有商户数据。

更准确的说法：

> Agent 能使用当前登录用户被授权访问的数据；它不绕过 Clink B 端权限体系，不直接连生产数据库。

## 产品决策点

1. 第一版是否必须流式输出？
   - 必须：B 端后端 `/query-stream` 要上线并验证。
   - 不必须：先用 `/query` JSON 同步回答。

2. 第一版是否必须查询真实账号数据？
   - 不必须：最快上线，作为页面指导和接入支持 Agent。
   - 必须：需要后端只读工具、权限校验、审计、脱敏。

3. 第一版是否接 Feishu？
   - 可以作为内部客服入口。
   - 多实例前需要 durable delivery ledger，避免重复发送。

4. 是否允许 Agent 执行业务操作？
   - 第一版建议不允许。
   - 后续如要允许退款、改订阅、改配置，必须单独做审批、权限、风控和审计。

## 当前结论

`handleBusinessProxyRequest` 技术上能连接真实 B 端业务 API，但产品最终形态不应该依赖浏览器侧身份或前端伪造字段。

真实上线应以 B 端后端为信任边界：后端认登录用户、派生商户身份、覆盖可信身份头，
再通过内网服务转发给 Agent gateway；Agent 只在这个权限范围内回答和调用工具。

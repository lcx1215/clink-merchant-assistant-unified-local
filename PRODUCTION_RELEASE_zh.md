# Customer Support Agent 正式上线说明

产品入口：`https://dashboard.clinkbill.dev/`

## 正式交付口径

Java `clink-gateway` 是唯一登录认证边界：

1. 验证 B 端登录态；
2. 从后端会话派生 tenant、merchant、person；
3. 删除浏览器提交的身份字段；
4. 转发可信身份头；
5. 通过内网地址调用 Agent。

Agent 只在公司内网静默接收 Java 网关请求，不再要求运维配置第二套共享密钥或
防重放存储。

```text
浏览器
  -> dashboard.clinkbill.dev
      -> /agent-api/**
          -> clink-gateway Java BFF
              -> 验证登录态
              -> 派生 tenant / merchant / person
              -> 转发后端身份头
              -> http://customer-support-agent-gateway:19950
```

Agent 的 `19950` 只在内网访问，不允许配置公网 Ingress、LoadBalancer、
NodePort、公共 DNS 或浏览器直连。网络策略只允许 Java 网关和平台健康检查访问。

## 必须上线的同源接口

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

Java 网关把它们转发到 Agent 内网同路径。`query-stream` 必须逐块透传，不能被
Java gateway、NGINX 或入口层缓冲成完整字符串。

## 运维必填配置

公司服务平台启动只需要：

```text
CODEX_API_KEY=<company injected model key>
DYNAMODB_RUNTIME_TABLE=<company assistant runtime table>
AWS_REGION=<company region>
```

直接启动容器时可用 `LLM_API_KEY` 代替 `CODEX_API_KEY`。模型 URL、协议和模型名由
`deploy/start.sh` 固定。DynamoDB 优先使用 IAM role 或 workload identity。

如果模型 key、`AWS_REGION`/`DYNAMODB_REGION` 或 `DYNAMODB_RUNTIME_TABLE`
任一尚未注入，Agent 进程和 `/livez` 保持存活，但 `/health`、`/readyz`
和 `/agent-api` 业务接口返回 `503`，不会进入可接流量状态。

## 公司侧上线步骤

1. 创建 DynamoDB runtime 表并授权 Agent 读写；
2. 部署 Agent，启动命令使用 `./deploy/start.sh uat` 或
   `./deploy/start.sh prod`；
3. K8s 模板自动创建内网 Service `customer-support-agent-gateway:19950`；
4. 用网络策略限制只有 Java `clink-gateway` 和健康检查可以访问；
5. Java 网关按默认内网地址调用 Agent；
6. NGINX/Ingress 把 `/agent-api/` 转到 Java 网关，并关闭 SSE buffering；
7. 发布包含 assistant UI 的 dashboard bundle；
8. 用真实 B 端登录态验收三条同源接口。

Java 网关配置只保留：

```yaml
assistant:
  agent-api-bff:
    enabled: true
    upstreamTimeoutMs: 300000
    localIdentity:
      enabled: false
```

转发身份头：

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
X-Agent-BFF-Roles
X-Agent-BFF-Scopes
```

浏览器提交的 `auth_context`、`identity_scope`、tenant、merchant、person 字段及其
变体必须在 Java 网关转发前删除。

## Agent 部署要求

```text
服务名: customer-support-agent-gateway
Git 仓库: git@gitlab.clinkpay.team:clink/pay/clink-merchant-assistant.git
分支: test
构建命令: npm ci --prefix services/gateway --omit=dev --ignore-scripts
启动命令: ./deploy/start.sh uat
服务端口: 19950，仅内网
健康检查: /health，仅平台或内网探针
```

源码启动入口只有 `deploy/start.sh`。完整说明见 `deploy/DEPLOY.md` 和 `README.md`。

## 验收标准

- Agent 内网 `/health` 返回 `200`；
- Agent 没有公网入口，浏览器无法直连 `:19950`；
- 未登录请求由 Java 网关拒绝；
- Java 网关传入的 tenant、merchant、person 与真实登录态一致；
- 浏览器伪造身份字段不能覆盖后端身份；
- `query` 和 `context-cards` 返回 JSON；
- `query-stream` 返回 `text/event-stream`；
- 首个 SSE event 在超时时间内到达，最终包含 `done`；
- `done.answer.reply` 非空；
- `model_status.degraded` 不是 `true`；
- runtime 表写入本次身份的 conversation 和完成事件；
- 浏览器看不到模型 key、AWS 凭据或内部 Agent 地址。

生产入口验收：

```bash
node integrations/dashboard/frontend-source/scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success \
  --stream-timeout-ms 12000
```

真实登录信息只能从受控环境注入，不能写入文档、截图、命令历史或 Git。

## 回滚

1. 前端回滚上一版 dashboard 静态 bundle；
2. NGINX/Ingress 撤掉 `/agent-api/` 代理，或设置
   `assistant.agent-api-bff.enabled=false`；
3. Agent 回滚上一版部署；
4. 重新验证登录态、身份隔离和 SSE。

前端 assistant UI、`/agent-api` 路由、Java 网关和 Agent 必须一起发布、一起回滚。

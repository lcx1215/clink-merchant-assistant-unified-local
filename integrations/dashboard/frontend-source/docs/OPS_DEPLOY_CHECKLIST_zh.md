# 客服 Agent 生产上线 · 运维/后端交付清单

目标域名：`https://dashboard.clinkbill.dev`

状态：代码已完成并完成本地生产拓扑验证。前端新 UI、Java `clink-gateway`
`/agent-api` BFF、`query-stream` SSE 透传、Agent gateway 均已在本地链路跑通。
上线剩余工作是公司侧配置，不需要推倒重来。

## 一句话拓扑

```text
浏览器
  -> dashboard.clinkbill.dev nginx/入口层
      -> 静态前端 dist
      -> /agent-api/**，必须在 SPA fallback 之前
          -> clink-gateway，Java 唯一生产 BFF
              -> 从 Sa-Token session 派生真实商户身份
              -> 剥离浏览器伪造身份字段
              -> 写入可信 tenant / merchant / person 头
              -> assistant gateway / Agent 大脑
```

浏览器只调同源 `/agent-api`。身份核验、模型密钥、运行时凭据和 operator
token 全部留在后端，不能进浏览器、静态 nginx、截图或日志。

## 必做配置

### 1. Nacos 配 Java BFF 属性

`assistant.agent-api-bff` 默认关闭，生产必须显式配置：

```yaml
assistant:
  agent-api-bff:
    enabled: true
    upstreamTimeoutMs: 300000
```

assistant gateway 默认通过 `http://customer-support-agent-gateway:19950` 调用，只允许受信后端工作负载访问，
不能从 dashboard 公网入口或浏览器直连。

把配置合入 Nacos `clink-gateway.yml`。不要修改
`clink-gateway-path-mapping.yml`；公司代码把它绑定为 `log-system-mapping`，
它不是 dashboard 的入口路由。也不要把 `/agent-api/**` 加入
`security.ignore.whites`。

### 2. nginx/Ingress 代理 `/agent-api` 并关闭 SSE 缓冲

如果入口层是 nginx，`/agent-api/` 必须在 SPA fallback 前，并加上 SSE 配置：

```nginx
location ^~ /agent-api/ {
    proxy_http_version 1.1;
    proxy_set_header Connection "";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_pass http://<clink-gateway internal service>;

    proxy_buffering off;
    proxy_request_buffering off;
    proxy_cache off;
    proxy_read_timeout 300s;
    proxy_send_timeout 300s;
}

location / {
    try_files $uri $uri/ /index.html;
}
```

Java gateway 已返回 `X-Accel-Buffering: no`，但 nginx 仍需要显式关闭 proxy
buffering。否则 `query-stream` 可能被憋成整段输出，或被 60 秒超时切断。

## 上线验收

有真实登录态时，由受控测试环境设置
`DASHBOARD_ASSISTANT_AGENT_API_AUTHORIZATION`、`DASHBOARD_ASSISTANT_AGENT_API_COOKIE`、
`DASHBOARD_ASSISTANT_AGENT_API_CLIENT_ID` 或 `DASHBOARD_ASSISTANT_AGENT_API_SA_TOKEN`
后运行；验证器不会打印这些值：

```bash
node scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success

node scripts/deploy/verify-dashboard-assistant-release.mjs \
  --live https://dashboard.clinkbill.dev
```

没有登录态时，`/agent-api` 返回 401/403 JSON 是可接受的，但不能返回 HTML、
`index.html`、404、405、501、5xx 或非法 JSON。

必须使用真实登录态，让 Java BFF 派生并转发真实 tenant、merchant、person。
不要用无登录态 curl 代替正式验收。期望：

```text
POST /agent-api/v1/assistant/context-cards
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
```

- `context-cards`：`200 application/json`
- `query`：`200 application/json`
- `query-stream`：`200 text/event-stream`，逐块出现 `event: start`、`delta`、
  `done`，且没有 `error`
- `done.schema_version=assistant.query_stream_done.v1`
- `done.answer.schema_version=assistant.response.v1`，且 `done.answer.reply` 非空
- `model_status.degraded` 不是 `true`
- Agent `/health=200`，runtime readiness 已通过 `PutItem`、`GetItem`、
  `Query` 和 `TransactWriteItems`
- runtime 表能查到本次测试身份的 conversation/event 记录

如果 `query-stream` 很久以后一次性吐出全部内容，就是 nginx/入口层还在缓冲。

## 本地验证结论

- Java gateway 目标测试覆盖登录态身份派生、递归身份字段剥离、可信三头覆盖和
  SSE 透传。
- 本地内部验证入口经 Java gateway 或 Node handoff BFF 到 assistant gateway，
  三接口通过；固定本地端口不属于产品契约。
- `query-stream` 返回 `text/event-stream`、`Cache-Control:
  no-cache, no-store, no-transform`、`X-Accel-Buffering: no`，并完整产生
  `start`、`delta`、`done`。

上线卡点是公司侧配置：Nacos `clink-gateway.yml` 的 BFF 开关和超时、
assistant gateway Nacos 注册、dashboard nginx/Ingress `/agent-api` 反向代理
和 SSE 关缓冲。

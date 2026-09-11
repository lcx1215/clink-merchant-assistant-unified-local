# Verification Summary

本文件记录当前仓库的本地验证结果，不包含密钥，也不把本地通过写成公司环境已部署。

## 2026-07-16 当前验证

- `npm run verify`：通过。
- Gateway：`323/323 pass`，`0 fail`，`0 skipped`。
- Context eval：`29/29 pass`。
- 内部拓扑：`8/8 pass`，`external_network=false`。
- `npm run build:test`：通过；这也是现有 TEST Jenkins 构建使用的仓库入口。
- `npm run verify:upload`：在排除 `.git`、`node_modules`、`.run`、`.tmp`、
  `.env` 和 `.agent.env*` 的临时副本中通过；临时副本随后删除。
- `npm audit --omit=dev --audit-level=high --prefix services/gateway`：
  `0 vulnerabilities`。
- dashboard backend handoff 的 20 个文件 checksum 全部通过，source 和 handoff
  verifier 均为 `status: ok`。
- Java gateway 合同静态检查通过：三条路由、五个可信身份头、内网 upstream、
  空权限默认值和旧 HMAC/replay 配置禁用均已覆盖。
- 本机没有可用 JDK，因此本轮没有重新执行 Java JUnit。不能把静态合同检查写成
  Java 工程真实编译或测试已在本机完成。

## 当前调用关系

```text
browser
  -> same-origin /agent-api/v1/assistant/*
  -> Java clink-gateway verifies B-end login
  -> Java derives tenant / merchant / person
  -> Java removes browser-supplied identity
  -> internal customer-support-agent-gateway:19950
  -> one DynamoDB runtime table + company model gateway
```

Java 到 Agent 之间不再使用共享 HMAC、timestamp、nonce、body hash 或 replay
表。Java 只转发以下五个后端生成的身份头：

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
X-Agent-BFF-Roles
X-Agent-BFF-Scopes
```

`roles` 和 `scopes` 默认是空列表，不能把所有登录用户默认标成管理员。真实权限
应由 Java 登录态或后端权限系统派生。

生产模式下，旧 `/v1/assistant/*` 直连接口不会因为
`AGENT_GATEWAY_AUTH_REQUIRED=false` 被公开放行；它们返回
`404 gateway_direct_routes_disabled`。浏览器只使用同源 `/agent-api`。

## 运行态与隔离

正式环境只需要一张：

```text
DYNAMODB_RUNTIME_TABLE
```

该表保存 runs、events、conversations、insights 和 idempotency，并按
tenant、merchant、person 做读写隔离。主键结构是字符串 `pk` HASH key 和
字符串 `sk` RANGE key。runtime readiness 会真实执行 `PutItem`、
`TransactWriteItems`、`GetItem` 和强一致 `Query`，确认表状态、结构和读写权限。

内部拓扑验证覆盖：

- 缺可信身份头返回 `401`；
- 浏览器伪造身份不会进入 Agent 身份范围；
- 同身份可以读取自己的会话；
- 跨 tenant 读取结果为空；
- `query`、`context-cards` 和 `query-stream` 均通过；
- SSE 完整出现 `start`、`delta`、`done`，并关闭缓冲；
- conversation/event 持久化成功后才返回回答，`done.answer.reply` 非空；
- 真实 UAT 验收必须确认 `model_status.degraded` 不是 `true`；
- Nacos 注册、心跳、注销和正常停机通过本地 fixture。

如果模型 key、明确的 DynamoDB/AWS 区域或 `DYNAMODB_RUNTIME_TABLE` 任一尚未
注入，进程和 `/livez` 保持存活，但 `/health`、`/readyz` 和三条
`/agent-api` 业务接口返回 `503`。这样 Pod 不会因配置缺失反复崩溃，也不会
被当作可接流量实例。

## 交付边界

Spring Cloud Gateway handoff 包含：

- `query`、`query-stream`、`context-cards` 三条 POST 路由；
- 64 KiB 请求体上限，超限返回 `413`；
- 浏览器身份字段递归删除；
- 五个可信身份头覆盖；
- `query-stream` SSE 禁缓冲。

Agent 容器和 `deploy/start.sh` 固定：

```text
NODE_ENV=production
PORT=19950
AGENT_GATEWAY_AUTH_REQUIRED=false
AGENT_API_BFF_ENABLED=true
```

运维仍需按环境注入：

```text
CODEX_API_KEY or LLM_API_KEY
DYNAMODB_RUNTIME_TABLE
AWS_REGION
```

Nacos 是可选服务发现能力，不是 Java 到 Agent 身份校验，也不替代 DynamoDB
运行态存储。

## 尚未证明

本轮没有：

- push GitLab；
- 触发或修改 Jenkins；
- 修改 Jenkins job、参数、历史记录或他人工作区；
- 访问真实 TEST/UAT/PROD DynamoDB；
- 操作 ArgoCD、Kubernetes、Nacos 或 dashboard；
- 使用真实 B 端登录态跑 `/agent-api`；
- 验证真实模型 key 和环境变量是否已经注入。

因此当前结论是“代码和本地交付门禁通过”，不是“TEST/UAT/PROD 已上线”。
TEST 必须先确认变量注入，再沿现有 GitLab -> Jenkins -> ArgoCD -> K8s 链路
验证；UAT 和 PROD 仍需分别确认资源映射、审批和回滚责任，不能由 TEST 自动推断。

Webhook、support inbox 或第三方回调自身的 HMAC 验签仍是独立安全能力，不属于
本次删除的 Java -> Agent 内网身份跳转，不能一并移除。

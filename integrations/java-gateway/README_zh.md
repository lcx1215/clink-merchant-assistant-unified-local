# Java clink-gateway BFF 交付说明

本目录只包含客服 Agent 接入 `clink-gateway` 需要的代码，不包含真实配置值。

## 交付文件

`files/` 保留 `clink-gateway` 原仓库相对路径。核心文件：

```text
AgentApiBffException.java
AgentApiBffIdentity.java
AgentApiBffIdentityResolver.java
AgentApiBffRequestPreparer.java
AgentApiBffProperties.java
AgentApiBffController.java
```

不要覆盖 `AuthFilter.java` 或 `AgentApiKeyAuthFilter.java`。它们属于
`clink-gateway` 原有鉴权，不是本次 Agent BFF 改动。

## Java 职责

Java gateway 提供：

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

Java 必须：

1. 用现有登录态校验 B 端用户。
2. 从后端 session 派生 tenant、merchant、person。
3. 递归删除浏览器传入的身份字段及其命名变体。
4. 向 Agent 转发五个可信身份头：

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
X-Agent-BFF-Roles
X-Agent-BFF-Scopes
```

5. 通过内网地址 `http://customer-support-agent-gateway:19950` 转发请求。
6. `query-stream` 使用 WebFlux/DataBuffer 逐块透传。

Java 与 Agent 之间不再配置 HMAC、timestamp、nonce、body hash 或 replay store。

## Gateway 配置

```yaml
assistant:
  agent-api-bff:
    enabled: true
    upstreamTimeoutMs: 300000
```

TEST/UAT/PROD 不再分别维护 `upstreamBaseUrl`。Gateway 使用 Spring Cloud
默认值 `http://customer-support-agent-gateway:19950` 调用 Agent。

Agent 的 `19950` 端口不能公网暴露，只允许 Java 网关内网访问。

## 验证

在 `clink-gateway` 仓库内：

```bash
mvn -ntp -Dtest=AgentApiBffRequestPreparerTest,AgentApiBffIdentityResolverTest,AgentApiBffPropertiesTest,AgentApiBffControllerTest test
```

真实登录态链路：

```bash
node integrations/dashboard/frontend-source/scripts/deploy/verify-dashboard-assistant-agent-api.mjs \
  --base https://dashboard.clinkbill.dev \
  --require-success \
  --stream-timeout-ms 12000
```

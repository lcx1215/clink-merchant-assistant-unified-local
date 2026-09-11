---
schema: service-context/v1
service_name: clink-gateway
display_name: 网关服务
service_type: spring-cloud-gateway-service
lifecycle: active
source: code-scan-refresh
last_reviewed: 2026-07-16
---

# 网关服务

## 1. 服务一句话说明

作为系统入口网关，承载全局过滤、鉴权上下文、国际化语言处理、日志融合和后端服务路由能力。

本文件按当前仓库代码、README/docs、Controller、Dubbo、Consumer、domain 和 mapper 扫描维护；没有从仓库确认的信息会标记为待补充。

## 2. 基础信息

| 项目 | 内容 |
|---|---|
| 仓库目录 | `clink-gateway` |
| Maven groupId | `com.github.xiaoymin` |
| Maven artifactId | `clink-gateway` |
| Java 版本 | 17 |
| 启动类 | `src/main/java/com/clink/gateway/ClinkGatewayApplication.java` |
| 配置文件 | `src/main/resources/application.yml` |
| 参考文档 | 未在仓库中发现，待补充 |

## 3. 核心职责

本服务负责：

- 提供 Spring Cloud Gateway 入口
- 执行全局过滤器、语言上下文和认证相关处理
- 调用 API Key、CWallet、KMS、日志融合等远程服务补充上下文
- 为 B 端商户后台提供同源 `/agent-api` assistant BFF：从已登录后端
  session 派生 tenant / merchant / person，递归剥离浏览器伪造身份字段，只用
  `X-Agent-BFF-Tenant-Id`、`X-Agent-BFF-Merchant-Id`、
  `X-Agent-BFF-Person-Id`、`X-Agent-BFF-Roles`、`X-Agent-BFF-Scopes`
  向 assistant gateway 传递可信身份；同步 query/context-cards 返回 JSON，
  `query-stream` 使用 `text/event-stream` 禁缓冲 chunk 透传
- 保护后端服务免于直接暴露给外部流量

本服务不负责：

- 不拥有业务领域数据
- 不实现订单、支付、钱包等业务状态机
- 不在网关中加入绕过服务边界的业务写逻辑
- 不把模型密钥、DynamoDB/AWS 凭据或 assistant operator token 暴露给浏览器

## 4. 服务边界

- 本服务只能通过公开 HTTP、Dubbo 或消息契约访问其他服务。
- 禁止直接访问其他服务数据库或复制其他服务核心状态机。
- 新增职责前先判断是否属于当前服务拥有的数据和业务边界。

### 4.1 拥有的数据

未在仓库中发现，待补充。

### 4.2 持久化入口

未在仓库中发现，待补充。

### 4.3 配置项 Properties 与 Nacos 类型

Nacos 配置源：

| Nacos 类目 | DataId/配置 | 实际类型 | 作用 |
| --- | --- | --- | --- |
| 服务发现 | `spring.cloud.nacos.discovery` | nacos-discovery | 按 `@nacos.discovery.group@` 和 `${spring.profiles.active}` namespace 注册当前服务实例。 |
| 配置中心 | `application-common.yml` | yaml | 公共 Spring/Dubbo/Redis/日志等基础配置。 |
| 配置中心 | `${spring.application.name}.yml` | yaml | 当前服务专属业务开关、阈值、外部依赖和敏感键名引用配置。 |
| 配置中心 | `clink-gateway-path-mapping.yml` | yaml | `log-system-mapping` 日志资源路径说明；不是 dashboard HTTP 入口路由，不能在这里添加 `/agent-api/**`。 |
| 配置中心 | `clink-sqs-topic.yml` | yaml | AWS SQS 队列、Topic、DLQ 与消息订阅绑定配置。 |

Assistant BFF 的生产入口要求：

- Nacos `clink-gateway.yml` 下发 `assistant.agent-api-bff` 参数；当前 Agent 仓
  只保留 `deploy/start.sh` 和短中文 `deploy/DEPLOY.md` 作为部署入口说明，完整
  配置说明见仓库根目录 `README.md`。
- `dashboard.clinkbill.dev/agent-api/**` 由 dashboard nginx/Ingress 代理到本
  服务，必须放在 SPA fallback 前。
- 不把 `/agent-api/**` 加入 `security.ignore.whites`；Sa-Token 继续校验真实
  B 端登录态，Controller 再从 session 派生身份。
- 不在 `clink-gateway` 内创建指向 `lb://clink-gateway` 的自路由。
- Nacos 只负责 `clink-gateway` 自身配置下发；客服 Agent 的对话、知识库、模型调用仍由
  assistant gateway 承载，Agent 上游地址默认是 `http://customer-support-agent-gateway:19950`。

Properties 定义与作用：

| 配置项/Properties | 定义与作用 | 代码范围 |
| --- | --- | --- |
| `api-key-auth` / `ApiKeyAuthConfig` | 网关路由、白名单、API Key 验签和解密开关配置。 字段：`signatureEnabled`、`keyLength`、`timestampTolerance`、`maxBodySize`、`pathKeyTypeRules`、`pattern`、`allowedKeyTypes`。 | `src/main/java/com/clink/gateway/config/ApiKeyAuthConfig.java` |
| `security.agent-customer.ignore` / `AgentCustomerIgnoreWhiteProperties` | 网关路由、白名单、API Key 验签和解密开关配置。 字段：`whites`。 | `src/main/java/com/clink/gateway/config/properties/AgentCustomerIgnoreWhiteProperties.java` |
| `api-decrypt` / `ApiDecryptProperties` | 网关路由、白名单、API Key 验签和解密开关配置。 字段：`enabled`、`headerFlag`。 | `src/main/java/com/clink/gateway/config/properties/ApiDecryptProperties.java` |
| `spring.cloud.gateway` / `CustomGatewayProperties` | 网关路由、白名单、API Key 验签和解密开关配置。 字段：`requestLog`。 | `src/main/java/com/clink/gateway/config/properties/CustomGatewayProperties.java` |
| `security.ignore` / `IgnoreWhiteProperties` | 网关路由、白名单、API Key 验签和解密开关配置。 字段：`whites`。 | `src/main/java/com/clink/gateway/config/properties/IgnoreWhiteProperties.java` |
| `log-system-mapping` / `LogSystemMappingProperties` | 外部化运行参数。 字段：`path`、`displayName`、`resourceId`、`mappings`、`notConfig`。 | `src/main/java/com/clink/gateway/config/properties/LogSystemMappingProperties.java` |
| `assistant.agent-api-bff` / `AgentApiBffProperties` | B 端同源 assistant BFF 配置。字段：`enabled`、`upstreamBaseUrl`、`upstreamTimeoutMs`、`maxBodyBytes`、`defaultRoles`、`defaultScopes`。启用后默认调用 `http://customer-support-agent-gateway:19950`。 | `src/main/java/com/clink/gateway/config/properties/AgentApiBffProperties.java` |
| 直接 `@Value` 配置键组 | 未封装为 Properties 类的直接读取配置；键组示例：`spring.profiles.active`、`cwallet.apikey.hash-salt-key-name`。只记录 key 名，不记录真实值。 | `src/main/java/com/clink/gateway/filter/AgentApiKeyAuthFilter.java`<br>`src/main/java/com/clink/gateway/filter/ApiKeyAuthFilter.java` |

### 4.4 核心场景逻辑与代码范围

| 核心场景 | 逻辑说明 | 代码范围 |
| --- | --- | --- |
| API Key 与客户鉴权 | 在网关层完成 API Key、Agent、Customer token 鉴权和白名单放行。 | `src/main/java/com/clink/gateway/filter`<br>`src/main/java/com/clink/gateway/config/ApiKeyAuthConfig.java`<br>`src/main/java/com/clink/gateway/config/properties` |
| 路由与路径映射 | 使用 Spring Cloud Gateway 完成后端服务转发；`clink-gateway-path-mapping.yml` 仅为日志资源路径说明。dashboard `/agent-api` 入口代理属于 nginx/Ingress。 | `src/main/java/com/clink/gateway/ClinkGatewayApplication.java`<br>`src/main/resources/application.yml` |
| 国际化和请求上下文 | 处理 Accept-Language、trace 和日志融合上下文。 | `src/main/java/com/clink/gateway/filter/GlobalI18nFilter.java`<br>`src/main/java/com/clink/gateway/config/properties/LogSystemMappingProperties.java` |
| 请求解密与安全例外 | 按配置控制 API 解密和忽略路径，避免在业务服务中重复处理网关职责。 | `src/main/java/com/clink/gateway/config/properties/ApiDecryptProperties.java`<br>`src/main/java/com/clink/gateway/config/properties/IgnoreWhiteProperties.java` |
| Assistant 同源 BFF | 浏览器只调用 `/agent-api/v1/assistant/{query,query-stream,context-cards}`；网关先校验登录态，从 Sa-Token/LoginHelper/MerchantHelper 派生当前 tenant/merchant/person，递归剥离请求体中的身份字段变体；通过内网 Service 地址调用 Agent；只由后端生成并转发五个 `X-Agent-BFF-*` 可信身份头；`query-stream` 禁缓冲并逐 chunk 透传；上游错误只返回安全错误码。 | `src/main/java/com/clink/gateway/controller/AgentApiBffController.java`<br>`src/main/java/com/clink/gateway/assistant/AgentApiBffIdentityResolver.java`<br>`src/main/java/com/clink/gateway/assistant/AgentApiBffRequestPreparer.java` |

### 4.5 当前 Filter 执行顺序

网关当前有三类过滤链：WebFlux `WebFilter` 先包住整个请求；进入 Spring Cloud Gateway 后再执行自定义 `GlobalFilter` 和框架内置路由过滤器；命中具体 route 后，才会执行 route 级 `GatewayFilterFactory` 生成的过滤器。Gateway `GlobalFilter` 按 `Ordered` 数值从小到大执行前置逻辑，响应返回时后置逻辑按相反方向展开。

#### 4.5.1 WebFilter 层

| 顺序 | Filter | 类型/Order | 关键作用 |
| --- | --- | --- | --- |
| 1 | GlobalCorsFilter | `WebFilter` / `Ordered.HIGHEST_PRECEDENCE` | 为跨域请求补充 CORS 响应头；`OPTIONS` 预检请求直接返回 `200`，不会继续进入 Gateway 路由链。 |
| 2 | getSaReactorFilter | `SaReactorFilter` / 未显式 `Ordered` | Sa-Token B/Admin 侧全局鉴权；包含 `/**`，但排除 `security.ignore.whites`、`/api/**`、`/c/**`、`/agent/**`、`/a/**`、`/actuator/**` 等路径；校验登录态和 `clientid` 与 token extra 是否一致。 |
| 3 | actuatorFilter | `SaReactorFilter` / 未显式 `Ordered` | 仅匹配 `/actuator`、`/actuator/**`，使用 Nacos discovery metadata 中的用户名密码做 Basic Auth。 |

说明：两个 `SaReactorFilter` bean 没有显式实现 `Ordered`，且匹配路径基本互斥；如后续需要严格控制它们与其他 `WebFilter` 的顺序，需要显式包装/声明 order。

#### 4.5.2 Gateway GlobalFilter 层

| 执行顺序 | Filter | Order | 适用范围 | 关键作用 |
| --- | --- | --- | --- | --- |
| 1 | GlobalI18nFilter | `Ordered.HIGHEST_PRECEDENCE` | 所有 Gateway 请求 | 规范化 `content-language` 和 `Accept-Language`，仅保留支持的中英文语言区域，写入 `LocaleContextHolder` 并向下游透传规范化后的语言头。 |
| 2 | GlobalCacheRequestFilter | `Ordered.HIGHEST_PRECEDENCE + 1` | JSON 请求 | 缓存请求 body，解决 WebFlux body 只能读取一次的问题；后续日志和 API Key 签名校验依赖这里的缓存。 |
| 3 | ForwardAuthFilter | `-100` | 所有 Gateway 请求 | 当 Sa-Token `checkSameToken` 开启时，为转发到内部服务的请求追加 `Same-Token`，用于内部服务外网隔离。 |
| 4 | GlobalLogFilter | `-99` | `spring.cloud.gateway.requestLog=true` 时 | 记录请求开始/结束、耗时、脱敏后的请求参数；装饰响应以采集 2xx JSON/text 响应，并投递/降级保存操作日志。 |
| 5 | CustomerAuthFilter | `-98` | `/c/**`，排除 redirect/callback、exec-detail、session pay、portal login、merchantInfo 等白名单 | C 端 customer token 鉴权，失败时按 Sa-Token 错误码映射为网关统一错误响应；成功时注入 CAT trace 头继续向下游转发。 |
| 6 | ApiKeyAuthFilter | `-97` | `/api/**` | 校验 API Key 格式、环境、时间戳、key type/path 规则、KMS hash、Redis 缓存、平台 API Key 状态、IP 白名单和签名；向下游注入 `X-API-Key`、`X-Key-Type`、`X-Hash-Key-Value`、`X-Tenant-ID`、`X-Merchant-ID`。 |
| 7 | AgentApiKeyAuthFilter | `-96` | `/agent/**`，排除 `/agent/cwallet/customer/bootstrap` | 校验 cwallet customer API key，使用 KMS hash、Redis 缓存和 `AgentCWalletService` 查询客户密钥；向下游注入 customer/tenant/merchant 头。 |
| 8 | AgentCustomerAuthFilter | `-95` | `/a/**`，排除 `security.agent-customer.ignore.whites` | A 端 customer token 鉴权，按 Sa-Token 错误码映射为 agent customer 语义的网关错误响应；成功时注入 CAT trace 头。 |
| 9 | CatGlobalFilter | `102` | 所有 Gateway 请求；若已存在 CAT Transaction 则跳过创建 | 创建网关 URL 级 CAT transaction、注入 CAT trace 请求头、记录 client info，并在响应成功/异常时完成 CAT 状态。 |
| 10 | GlobalResponseStatusFilter | `Ordered.LOWEST_PRECEDENCE`，默认启用 | `spring.cloud.gateway.filter.global-response-status.enabled=true` 或未配置 | 在响应完成后记录 HTTP status，并写入 CAT `Gateway.Response` event。 |

#### 4.5.3 Route GatewayFilter 层

| Filter | 类型/顺序 | 关键作用 |
| --- | --- | --- |
| BlackListUrlFilter | `AbstractGatewayFilterFactory`，仅在路由配置引用时生效；当前代码未显式定义 order | 对命中 route 的请求路径做黑名单正则匹配，命中后直接返回“请求地址不允许访问”，不继续转发到后端服务。 |

#### 4.5.4 异常处理器

以下组件不是普通 filter，但会影响失败响应：

| 组件 | 类型/Order | 关键作用 |
| --- | --- | --- |
| SentinelFallbackHandler | `WebExceptionHandler` / `Ordered.HIGHEST_PRECEDENCE` | Sentinel 网关限流异常响应，返回“请求超过最大数，请稍候再试”。 |
| GatewayExceptionHandler | `ErrorWebExceptionHandler` / `@Order(-1)` | 网关统一异常处理，把服务未找到、响应状态异常和内部异常转换为统一 WebFlux 响应。 |

### i18n 配置与对外输出

| 项目 | 内容 |
| --- | --- |
| i18n 配置现状 | 存在本地 i18n 资源，位于 `src/main/resources/i18n/messages*.properties`。 |
| 对外输出要求 | 新增或修改 exception msg、校验提示、customer 可见文案、Webhook 通知文案等对外输出时，必须使用 i18n key 和翻译资源，不得直接硬编码自然语言；新增语言时需同步补齐对应语言文件，并校验默认语言回退。 |

## 5. 对外接口

### 5.1 HTTP Controller

| Controller | 代码位置 | 路径摘要 |
| --- | --- | --- |
| AgentApiBffController | `src/main/java/com/clink/gateway/controller/AgentApiBffController.java` | `/agent-api/v1/assistant`<br>`/query`<br>`/query-stream`<br>`/context-cards` |

### 5.2 Dubbo Provider

未在仓库中发现，待补充。

## 6. 入站异步消息

未在仓库中发现，待补充。

## 7. 出站依赖

本服务通过 Dubbo/Reference 依赖以下远程接口。变更调用前需要确认下游契约、超时、幂等和失败策略。

- `AgentCWalletService`
- `KmsDataKeyPairService`
- `RemoteApiKeyService`
- `RemoteLogFusionService`
- Assistant gateway HTTP upstream（默认 `http://customer-support-agent-gateway:19950`；仅接受 Java BFF 从已登录 session 派生的可信身份头）

## 8. 配置与安全

- 配置来源以 `src/main/resources/application.yml`、环境变量、Nacos/配置中心和部署脚本为准。
- 本文件只记录配置边界，不记录真实密钥、token、证书、数据库密码或生产环境地址。
- 新增外部依赖时，需要同时补充调用超时、重试、降级和幂等策略。
- 涉及 KMS、卡号、邮箱、支付凭证、API Key 等敏感数据时，日志和错误信息必须脱敏。
- 浏览器请求体和请求头里的身份字段永远不可信。Java BFF 必须先校验登录态，
  递归删除请求体身份字段，再用后端 session 派生的 tenant、merchant、person、
  roles、scopes 覆盖对应 `X-Agent-BFF-*` 头。
- Assistant gateway 只应部署在受控内网，通过固定内网 Service 提供给 Java BFF，
  不对浏览器或公网直接开放。

## 9. 数据一致性与失败策略

- 单服务内状态变更优先使用本地事务保证一致性。
- 跨服务流程通过公开接口、消息和补偿任务协作，不使用跨服务数据库写入。
- 消息 Consumer 和外部回调需要按业务键或事件 ID 保证幂等。
- 调用远程服务失败时，不允许无限重试；需要明确超时、重试次数、补偿或人工处理路径。

## 10. 常见修改指引

- 修改对外 HTTP API：同步检查 Controller、请求/响应 BO/VO、权限、错误码和调用方兼容性。
- 修改 Dubbo 接口：先更新 `clinkpay` 中对应 API 合约，再更新 Provider 和 Consumer，避免破坏二方包兼容。
- 修改领域状态：优先查找 service、handler、repository、consumer 中已有状态流转规则，补充单元测试或集成测试。
- 新增消息消费：明确 topic/queue、幂等键、重试策略、失败告警和死信处理方式。
- 新增外部服务依赖：登记到本文档第 7 节，并通过公开契约调用。
- 修改 `ext`/`extra` 扩展字段时必须做增量更新或局部修改，先读取并保留已有字段，只更新当前需求相关字段，禁止整段覆盖导致不相关字段丢失或语义被改写。
- `ext`/`extra` 当前在上下游调用、异步消息和 webhook 通知链路中承担数据通道作用；可以按契约调整字段，但必须保持链路透传能力，不能切断已有字段在上下游之间的传递。
- 修改或新增服务逻辑前，优先阅读并遵循 `clink-dev-skills`：[clink-dev-skills](https://gitlab.clinkpay.team/clink-public/clink-dev-skills)。
- 新增或补足关键逻辑打点，覆盖核心状态流转、外部调用、异步消息、异常分支和补偿路径；打点方式参考 `cat-skills`。
- 代码实现必须遵循 `coding-standards` 编码规范，保持命名、分层、异常处理、日志、测试和格式与项目约定一致。
- 新增对外输出（例如 exception msg、校验提示、customer 提示、Webhook 通知文案）时，必须使用 i18n key 和翻译资源，不得直接硬编码自然语言；新增语言时需同步补齐对应语言文件，并校验默认语言回退。

## 11. 测试策略

最快通用检查：

```bash
mvn test
```

当前仓库测试扫描结果：发现 4 个 `src/test/java` 测试文件。
- 新增代码需要编写对应的 `unit test`，相关模块覆盖率目标不低于 80%。
- Assistant BFF 目标测试：
  `mvn -Dtest=AgentApiBffRequestPreparerTest,AgentApiBffIdentityResolverTest,AgentApiBffPropertiesTest,AgentApiBffControllerTest test`。
- 本地 Java gateway + Assistant BFF 启动：
  `scripts/start-local-agent-gateway.sh`，默认启动 `clink-local-redis` 和 `clink-java-gateway` 两个 tmux session，Java gateway 监听 `http://127.0.0.1:8793`。

## 12. Agent 修改守则

- 修改本服务前先阅读本文件和相关 README/docs。
- 优先保持服务职责和数据边界不变，避免把其他服务职责搬入本服务。
- 不新增跨服务数据库访问，不在文档、日志或代码中写入真实密钥。
- 修改核心业务规则、外部契约、消息结构或状态流转时，必须补充或更新测试。
- 当 agent 新增或修改了与 `SERVICE.MD` 相关的信息后，必须同步更新对应的 `SERVICE.MD`，保持文档始终最新。
- 如果需求与本文档冲突，先说明冲突点、影响范围和最小变更方案，再改代码。

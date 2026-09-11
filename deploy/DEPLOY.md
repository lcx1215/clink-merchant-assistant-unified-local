# Agent 本地完整统一包

## 目标

本目录是客服 Agent 的本地完整统一包，包含后端、商户后台客服前端和已核对的知识包。
`local-full` 不绑定公司登录、远程模型、DynamoDB、Nacos、外部知识挂载或任何 Secret，
可在单机直接启动并验证完整问答链路。

```text
内网 Service: customer-support-agent-gateway:19950
端口: 19950，仅内网访问
健康检查: /readyz，仅平台或内网探针
启动命令: APP_ROOT="$PWD" ./deploy/start.sh local
公网入口: 禁止
浏览器直连: 禁止
默认外部连接: 关闭
```

Java 网关负责验证 B 端登录态并转发 tenant、merchant、person 身份头。Agent
静默接收内网请求，不需要运维维护第二套共享密钥或防重放存储。

## 本地运行任务

```text
本地分支: `codex/customer-support-agent-unified-local`
构建命令: `npm ci --ignore-scripts`
启动命令: `APP_ROOT="$PWD" ./deploy/start.sh local`
服务端口: 19950
健康检查: /readyz
```

本地启动目录至少包含：

```text
deploy/start.sh
services/gateway/src/server.mjs
services/gateway/package-lock.json
knowledge/
config/
package-lock.json
```

如果 checkout 不是在仓库根目录执行：

```bash
APP_ROOT="<本地 checkout 目录>" ./deploy/start.sh local
```

前端源码已经随本目录提供：

```bash
cd integrations/dashboard/merchant-portal
pnpm install --frozen-lockfile
pnpm --filter @vben/web-antd dev -- --host 127.0.0.1
```

前端开发服务器通过 loopback 代理访问 Agent；`local-full` 不需要前端 `.env`、公司登录或
外部服务。Agent 的运行记录保存在进程内存中，重启后本地会话和其他运行状态不会恢复。

## 默认边界

Agent 代码仍保留原有的公司网关合同和可选 Nacos 注册能力，但本地统一包默认不连接：

- 不需要手动创建 Kubernetes Service 或维护环境 URL；
- `NACOS_ENABLED=false`；不填写 Nacos 地址、用户名或密码；
- `local` profile 使用进程内存储、`local-knowledge` 本地知识模型适配器和仓库内置知识；
- `test`/`uat`/`prod` 才在显式绑定外部环境时使用对应的生产适配器；
- `COMPANY_IDENTITY_BASE_URL`、`LLM_BASE_URL`、AWS 配置和所有 key 默认为空；
- 不创建公网 Ingress、LoadBalancer、NodePort 或公共 DNS；
- 不把 `19950` 配到 dashboard 域名；
- 网络策略只允许 Java 网关和平台健康检查访问；
- 个人机器 IP、局域网临时地址和公共预览地址不能作为正式 upstream。

Docker 正式运行时只加入后端内网，不发布宿主机端口：

```bash
docker build -f services/gateway/Dockerfile -t customer-support-agent-gateway .
docker run --rm \
  --name customer-support-agent-gateway \
  --network <company-backend-network> \
  --expose 19950 \
  --env-file <company-managed-env-file> \
  customer-support-agent-gateway
```

根目录 `docker-compose.yml` 只用于本地辅助验证，并固定绑定 `127.0.0.1`。

Jenkins 共享流水线会检测 `code-clone/deploy/Dockerfile`，并从流水线工作目录构建；
该专用 Dockerfile 因此使用 `code-clone/` 作为 COPY 前缀。仓库根目录直接构建仍使用
`services/gateway/Dockerfile`。镜像同时保留 `/home/services/start.sh` 兼容入口，
供公司现有 Deployment 的启动命令调用。

## 启动脚本

常用命令：

```bash
APP_ROOT="$PWD" ./deploy/start.sh local
./deploy/start.sh uat
./deploy/start.sh prod
```

脚本固定：

```text
PORT=19950
NODE_ENV=production
AGENT_GATEWAY_AUTH_REQUIRED=false
AGENT_API_BFF_ENABLED=true
AGENT_MODEL_PROVIDER=local-knowledge
LLM_BASE_URL=(empty)
LLM_API_STYLE=responses
LLM_MODEL=gpt-5.6-terra
ASSISTANT_KNOWLEDGE_ENABLED=true (local-full)
NACOS_ENABLED=false
```

这些值描述完整本地档和外部部署档的边界。依赖安装放在构建阶段，启动脚本不执行 `npm ci`、
Prisma 或 Next.js 命令。

## 后续私有接入配置（当前不启用）

若未来重新接入外部环境，真实值必须来自部署平台、K8s Secret、Jenkins Credentials、
IAM/workload identity 或 Secret Manager，不能写进 Git，也不能写入本地统一包。

| 变量 | 用途 |
| --- | --- |
| `LLM_API_KEY` / `CODEX_API_KEY` / `OPENAI_API_KEY` | 私有模型凭据；当前为空。 |
| `DYNAMODB_RUNTIME_TABLE` | 保存会话、事件、运行记录、insights 和幂等状态。 |
| `AWS_REGION` | DynamoDB 所在 AWS 区域。当前三套模板固定为 `us-west-2`。 |

不要从旧的 TEST/UAT 配置复制凭据。若需要恢复外部能力，使用一次性的私有运行环境，
并在验证后清理。

```text
TEST: prod_merchant_assistant_test_runtime
UAT:  prod_merchant_assistant_uat_runtime
PROD: prod_merchant_assistant_prod_runtime
```

私有运行时可以在 checkout 根目录放不提交的 `.agent.env`：

```text
LLM_API_KEY=<private runtime injection>
```

`deploy/start.sh` 会自动读取 `.agent.env`。该文件不能提交到 Git。

## Java 网关合同（仅保留代码能力）

Java `clink-gateway` 必须完成：

1. 验证真实 B 端登录态；
2. 从后端会话派生 tenant、merchant、person；
3. 删除浏览器提交的身份字段及其命名变体；
4. 注入后端身份头；
5. 把同源 `/agent-api/v1/assistant/*` 转发到 Agent 内网同路径；
6. 保持 SSE chunk 透传。

身份头：

```text
X-Agent-BFF-Tenant-Id
X-Agent-BFF-Merchant-Id
X-Agent-BFF-Person-Id
X-Agent-BFF-Roles
X-Agent-BFF-Scopes
```

公司侧配置：

```yaml
assistant:
  agent-api-bff:
    enabled: true
    upstreamTimeoutMs: 300000
    localIdentity:
      enabled: false
```

## Service（默认关闭）

K8s Service 名固定为 `customer-support-agent-gateway`，端口固定 `19950`。
Node Agent 保留可选的同名 Nacos 注册能力，但本地统一包不会自动注册。只有明确设置
`NACOS_ENABLED=true` 并私有注入完整配置后才会尝试连接。

```text
TEST/UAT/PROD: only configured when the deployment platform explicitly injects external bindings
```

不需要人工在 Nacos 里创建服务记录，也不需要给 Agent 新增专属 Nacos secret。
如果公司 Nacos 策略拒绝无身份写入，Agent 会记录 `auth_rejected`，但不会影响
K8s Service 主链路。Java gateway 的默认调用地址仍是
`http://customer-support-agent-gateway:19950`。

Node URL-only 示例：

```bash
node scripts/nacos-url-only-registration-example.mjs \
  --base-url <private-nacos-base-url> \
  --namespace <private-namespace> \
  --service-name codex-url-only-probe \
  --ip 127.0.0.1 \
  --port 19950
```

脚本会注册临时实例并自动摘除；如果返回 `auth_rejected`，表示 Nacos 服务端拒绝
无身份写入，需要平台侧已有的 Nacos 写权限，而不是新增 Agent 对接字段。

部署后可通过 Agent 内网 `GET /manifest` 看脱敏注册状态：

```text
service_discovery.nacos.enabled
service_discovery.nacos.registered
service_discovery.nacos.last_error.reason
```

这里不会返回 Nacos 用户名、密码、token 或 AK/SK。

## 健康检查

```text
GET /readyz
```

外部 TEST/UAT/生产 profile 的 `/readyz` 会检查模型 key、明确注入的 DynamoDB 区域，
以及 runtime 表状态、结构和实际读写权限。`local-full` profile 不连接这些外部依赖，
不会把“本地进程可启动”误报为外部环境已就绪。

模型 key 和真实回答能力必须通过 `/agent-api` 查询验收，不能只看 `/health`。

健康检查成功只证明 Agent 进程和运行依赖正常，不代表 Java 路由、dashboard 入口
或真实登录态已经验收。

## 最小验收

1. Agent `/readyz` 只能从公司内网访问并返回 `200`；
2. Agent 没有公网入口；
3. Java 网关未登录请求返回登录错误；
4. Java 网关转发的 tenant、merchant、person 与登录态一致；
5. 浏览器伪造身份字段不能覆盖后端身份；
6. `/agent-api` 三接口经 Java 网关成功；
7. `query-stream` 返回实时 SSE；
8. runtime 表写入正确身份范围的数据；
9. 浏览器 Network 不出现 `:19950`、模型 key 或 AWS 凭据。

完整上线口径见根目录 `README.md` 和 `PRODUCTION_RELEASE_zh.md`。

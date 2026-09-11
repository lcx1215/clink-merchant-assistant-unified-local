# Clink Customer Support Agent：本地完整统一包

这是一个可直接检查和运行的统一交付树，包含 Agent 后端
(`services/gateway/`)、商户后台客服前端 (`integrations/dashboard/merchant-portal/`)、
已核对的知识包 (`knowledge/`) 以及本地启动、验证和发布边界。

`local-full` 是默认本地档：使用本地知识模型适配器、固定 demo 身份、内置知识和进程内运行存储，
不要求公司登录、远程模型、AWS/DynamoDB、Nacos、外部知识挂载或任何 Secret。没有配置 `.env`
也可以运行。test/uat/prod 的生产适配器仍保留，但只有部署平台显式注入外部配置和权限时才启用。

## 完整本地运行

```sh
npm ci --ignore-scripts
npm run verify:full-local
APP_ROOT="$PWD" ./deploy/start.sh local
```

另开终端启动前端：

```sh
cd integrations/dashboard/merchant-portal
pnpm install --frozen-lockfile
pnpm --filter @vben/web-antd dev -- --host 127.0.0.1
```

通常可访问 `http://127.0.0.1:5173`。Vite 开发代理把客服接口转发到
`http://127.0.0.1:19950`，浏览器不需要直连 Agent 端口。

`local-full` 的运行状态只保存在 Agent 进程内：会话、turns、运行记录、事件和幂等状态会在
重启后清空；这不代表生产持久化能力。

代码和测试是当前事实来源：

- 运行代码：`services/gateway/src/`
- 测试：`services/gateway/test/`
- 启动入口：`deploy/start.sh`（完整本地档：`local`）
- 发布清单：`production-manifest.json`

## 运行合同

```text
Dashboard
-> /prod-api/customer-support-agent/**
-> clink-gateway
-> lb://customer-support-agent-gateway
-> Agent:19950
```

Agent 接收完整 `/prod-api/customer-support-agent` 前缀，不配置 `StripPrefix`。业务接口：

```text
POST /prod-api/customer-support-agent/v1/assistant/context-cards
POST /prod-api/customer-support-agent/v1/assistant/query
POST /prod-api/customer-support-agent/v1/assistant/query-stream
GET  /prod-api/customer-support-agent/v1/assistant/conversations
GET  /prod-api/customer-support-agent/v1/assistant/conversations/:conversationId
```

在 test/uat/prod 外部档中，会话历史接口复用与问答相同的公司登录校验、功能白名单和
tenant/merchant/person 身份范围，并从显式绑定的持久化运行时读取当前身份可见的会话；
`local-full` 则使用进程内存实现同一接口合同。

`conversation_id` 是一条会话的稳定标识。每次成功问答都会把问题、回答、时间、页面上下文和
公开引用写入当前 profile 的运行存储；同一 `conversation_id` 的历史会在下一轮问答前恢复，
供模型延续上下文。会话列表按当前 tenant/merchant/person 精确隔离，将持久化 turns 聚合为
一条记录后再分页：首个问题作为标题，最新回答作为摘要，同时返回 `created_at`、
`updated_at` 和 `turn_count`。浏览器显式新建对话时才生成新的 `conversation_id`；
关闭再打开面板不应清空当前会话，用户也可以从历史列表恢复旧 ID 并继续提问。
列表通过 `limit` 控制单页数量；响应存在更多会话时返回不透明的 `next_cursor`，
下一页把它原样作为 `cursor` 查询参数传回。游标只定位现有 turns 聚合后的排序位置，
不会创建新的会话实体、索引或写入状态。

`/livez` 和 `/startupz` 只检查进程；`/health`、`/healthz`、`/readyz` 按当前 profile 检查
运行依赖和服务发现。local-full 不会把外部 DynamoDB、Nacos 或模型误报为已连接。

## 问答主链

每个请求按固定 8 步前进：

1. `received`：校验并清洗请求。
2. `authorized`：使用后端身份确定 tenant、merchant、person 范围。
3. `reserved`：预留幂等 interaction 或回放已完成结果。
4. `classified`：识别人工、代执行、安全风险或普通支持。
5. `grounded`：读取会话、知识和只读校验上下文。
6. `generated`：调用模型并完成必要的只读 Knowledge Tool 查询。
7. `validated`：校验结构化输出、语言、引用、安全和执行边界。
8. `completed`：记录唯一终态并返回公开回答。

本地主链同时记录 `assistant_run_step` 和 `assistant_run_io`。发布验证要求步骤完整按
1 到 8 前进，认证、会话、知识、只读工具、模型、终态提交和响应写入都有 I/O 终态；
缺步超时、慢调用、error/cancelled、I/O 预算超限或模型降级都会由同一 RunContext
审计报告为失败，不建立第二套工作流状态。

`query-stream` 使用 SSE，但模型生成中的 delta 只是候选文本。候选文本不会直接发送给
浏览器；只有最终回答完成校验并成功记录后，才按 `start -> delta... -> done` 输出。
所有 delta 拼接结果必须与 `done.answer.reply` 完全一致。

模型、校验或记录在提交前失败时，返回一个稳定的受控降级回答，不先展示半段内容再发
`error`。交互已经提交后发生连接中断时，不改写已记录终态，也不释放已完成的幂等预留。

## 模型和知识

模型负责理解问题并起草商户可读回答。后端始终负责：

- 身份、数据范围和授权；
- 转人工和执行边界；
- 结构化输出与公开字段；
- 引用过滤；
- 终态记录和幂等。

知识能力随 `local-full` 一起发布：

```text
knowledge/clink-official-docs.llms-full.txt
knowledge/payments-support.json
knowledge/clink-official-docs.json
knowledge/clink-integ-skills.json
knowledge/clink-payment-skills.json
```

`local-full` 默认读取上述文件、Skill registry 和 `llms-full.txt`，并设置
`ASSISTANT_KNOWLEDGE_ENABLED=true`；不会读取工作区外的数据。外部 test/uat/prod profile
仍可通过私有 mount 覆盖知识源。两份 Skill 只指导推理和查证顺序，
不提供执行权限，也不作为用户可见引用。

`local-full` 的 `AGENT_MODEL_PROVIDER=local-knowledge` 是包内离线模型适配器：它从当前请求的
内置知识证据生成受控回答并保留公开引用，不调用远程模型、公司网关或代理。`local-rule`
只作为未知/降级 provider 的兼容回退，不是完整本地档的默认路径。

用户可见来源只能是经过校验的 `https://docs.clinkbill.com` 地址。官方深层路径和锚点
保留；内部知识路径映射到文档首页；Dashboard、GitHub、仓库路径和其他域名不输出。

## 安全边界

浏览器提交的身份字段不可信，必须由后端解析真实身份。Agent 不得：

- 请求、显示或记录密钥、Token、Cookie、OTP、完整卡号或签名 Secret；
- 读取其他用户、商户或租户的数据；
- 声称执行了 CLI、支付、退款、Webhook 注册、配置、部署或生产变更；
- 承诺审批、退款、资金释放、拒付或风控结论。

明确要求人工时，回答保持一到两句。文档、FAQ、概念、接入和可解释的排障问题应直接
回答，不因话题涉及支付、退款、Webhook、安全或生产架构就自动转人工。

## 本地验证

要求 Node.js `>=20.19.0`。完整本地版先运行：

```bash
npm run verify:full-local
npm run verify:internal
npm run check:portable
git diff --check
cd integrations/dashboard/merchant-portal
NODE_OPTIONS=--max-old-space-size=4096 pnpm --filter @vben/web-antd typecheck
pnpm run build --filter=@vben/web-antd -- --mode production
```

再单独运行原有的 `npm test`、`npm run eval:knowledge` 和 `npm run eval:context`。真实模型抽测需要由当前 shell 私有注入模型凭据：

```bash
npm run eval:model:smoke
```

本地测试只证明代码和本地运行行为。构建、镜像、部署、Pod、Nacos、网关和登录后的真实
问答必须分别取得当前环境证据。

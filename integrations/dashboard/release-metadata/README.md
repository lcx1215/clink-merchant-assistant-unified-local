# Dashboard Assistant Source Handoff

```text
FRONTEND DIST STATUS: NOT BUILT
DO NOT DEPLOY THE 2026-07-09 DIST
```

这里不是可直接部署的前端 release 包。

2026-07-09 的旧 `dist` 不包含当前的锁屏隐藏、租户/商户切换重置、旧 SSE
隔离、功能开关和安全页面摘要修复，已经废弃。仓库中不再保留它的 release
manifest 和 dist checksum。

## 现在包含什么

- `backend-handoff/`：Java BFF、Nginx、SSE 和验收脚本。
- `dashboard-assistant-handoff.sha256`：当前 backend handoff 文件校验值。
- 前端源码切片位于 `../frontend-source/`。

这些文件可以用于对接和重新构建，但不能当成已经构建好的 dashboard 包。

## 前端负责人怎么做

目标仓库：

```text
git@gitlab.clinkpay.team:clink/merchant-portal-refactor.git
```

1. 从 `clink-merchant-assistant` 最新 `test` 分支复制：

```text
integrations/dashboard/frontend-source/apps/web-antd/src/api/assistant-support.ts
integrations/dashboard/frontend-source/apps/web-antd/src/components/assistant-support/
integrations/dashboard/frontend-source/apps/web-antd/src/locales/langs/zh-CN/assistantSupport.json
integrations/dashboard/frontend-source/apps/web-antd/src/locales/langs/en-US/assistantSupport.json
```

2. 只在真实 `basic.vue` 中增量挂载组件，不覆盖整个文件。
3. `auth.vue` 不修改，登录页不挂 Agent。
4. `VITE_CLINK_ASSISTANT_ENABLED` 是 Vite 构建时变量。可靠开启构建开关，
   二选一：
   - mode 专属配置：test 写入 `apps/web-antd/.env.test`，UAT/staging 写入
     `apps/web-antd/.env.staging`，内容为
     `VITE_CLINK_ASSISTANT_ENABLED=true`；
   - CI 环境变量注入：先在 `turbo.json` 的 `globalEnv` 或 `tasks.build.env`
     声明 `VITE_CLINK_ASSISTANT_ENABLED`。
5. 不要只在命令前写环境变量。当前 Turborepo 严格环境模式会过滤未声明变量，
   导致 `pnpm run build:staging` 显示成功但入口仍关闭。
6. 在真实前端仓库执行公司标准的 typecheck 和实际 test/UAT build。
7. 检查最终 `dist/static/js` 命中
   `VITE_CLINK_ASSISTANT_ENABLED:"true"`。只有 Turbo `11/11` 不算开关验收。
8. 构建完成后生成新的 release ID、archive、manifest 和 checksum。

配置完成后必须重新执行 `pnpm build`；部署后只修改容器环境变量不会生效。

旧 `dashboard-assistant-20260709-060140Z` 不能复用。

前端 identity key 只用于租户/商户切换时清空聊天和隔离旧 SSE，不用于权限。
真实 tenant、merchant、person 必须由 Java BFF 根据登录态在后端派生。

## 接口链路

```text
Browser
-> same-origin /agent-api/**
-> Java clink-gateway BFF
-> independent Agent :19950
```

浏览器不能直连 `:19950`，请求不能经过 demo-site，前端不能持有可信身份头、
gateway token 或模型密钥。

## 联调前确认

- Agent 容器端口和 Service `targetPort` 都是 `19950`。
- Java BFF upstream 指向独立 Agent `:19950`。
- Java BFF 设置 `upstreamTimeoutMs=300000`。
- `/agent-api/**` 在 SPA fallback 之前匹配。
- `query-stream` 关闭代理缓冲。
- Java BFF 把浏览器伪造的 `auth_context`、`identity_scope`、`tenant_id`、
  `merchant_id`、`person_id` 及其变体递归剥离。
- Java BFF 覆盖
  `X-Agent-BFF-Tenant-Id`、`X-Agent-BFF-Merchant-Id`、
  `X-Agent-BFF-Person-Id`，可选再补 `X-Agent-BFF-Roles`、
  `X-Agent-BFF-Scopes`。
- Agent `/health` 已验证 runtime 表 `pk`/`sk` 和真实
  `PutItem`、`GetItem`、`Query`、`TransactWriteItems`。
- 真实登录态下，同源 `/agent-api` 可以调用
  `context-cards`、`query` 和 `query-stream`。
- SSE 完整出现 `start`、`delta`、`done`，`done.answer.reply` 非空，
  `model_status.degraded` 不是 `true`。
- `query` 成功返回、`query-stream` 出现 `done` 后，runtime 表能立即查到当前
  测试身份的 conversation 和 `assistant.response.completed` event。

只有新的前端 UAT 构建完成并通过浏览器验收后，才可以交给运维部署。

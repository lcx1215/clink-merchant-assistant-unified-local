# B-end Source Handoff

```text
FRONTEND DIST STATUS: NOT BUILT
DO NOT DEPLOY THE 2026-07-09 DIST
```

当前目录只提供源码和 B-end 对接文件，不提供可部署的 dashboard `dist`。

旧 release：

```text
dashboard-assistant-20260709-060140Z
```

该 release 缺少当前前端安全和身份切换修复，禁止发布。

## 前端先完成

1. 把最新 `test` 分支中的前端源码切片增量合入
   `merchant-portal-refactor`。
2. 保留真实 `basic.vue` 的 watermark、锁屏、环境切换和登录过期逻辑。
3. 可靠开启构建开关，二选一：
   - 在 test 使用 `apps/web-antd/.env.test`，在 UAT/staging 使用
     `apps/web-antd/.env.staging`，写入 `VITE_CLINK_ASSISTANT_ENABLED=true`；
   - 如果由 CI 注入，在 `turbo.json` 的 `globalEnv` 或 `tasks.build.env` 声明
     `VITE_CLINK_ASSISTANT_ENABLED`。
4. 不要只依赖命令前的环境变量；Turborepo 严格环境模式会过滤未声明变量。
5. 在真实前端工程重新执行 typecheck 和实际 test/UAT build。
6. 检查最终 `dist/static/js` 已包含
   `VITE_CLINK_ASSISTANT_ENABLED:"true"`；只看到 Turbo `11/11` 不算通过。
7. 生成新的 release ID、archive、manifest 和 checksum。

## B-end 可以并行完成

```text
POST /agent-api/v1/assistant/query
POST /agent-api/v1/assistant/query-stream
POST /agent-api/v1/assistant/context-cards
```

链路：

```text
Browser -> /agent-api/** -> Java BFF -> independent Agent :19950
```

要求：

- Java BFF 从真实登录态派生 tenant、merchant 和 person。
- 浏览器身份字段必须剥离。
- Java BFF 覆盖
  `X-Agent-BFF-Tenant-Id`、`X-Agent-BFF-Merchant-Id`、
  `X-Agent-BFF-Person-Id`，可选再补 `X-Agent-BFF-Roles`、
  `X-Agent-BFF-Scopes`。
- Java BFF upstream 只能指向独立 Agent `:19950`，并设置
  `upstreamTimeoutMs=300000`。
- `query-stream` 必须保持 SSE 流式透传并关闭缓冲。
- 浏览器不能直连 Agent，也不能经过 demo-site。
- 前端 identity key 只隔离会话和旧 SSE，不用于权限。

## 允许部署的条件

只有以下条件全部满足后，才能部署新的前端包：

- 新 UAT build 已生成，不再引用 2026-07-09 release。
- 新包包含 `assistant-support`、`agent-api`、`context-cards` 和
  `assistant/query` 标记。
- `context-cards`、`query` 和 `query-stream` 浏览器联调通过。
- `query-stream` 完整出现 `start`、`delta`、`done`，回答非空且模型未降级。
- Agent `/health` 已通过 runtime `PutItem`、`GetItem`、`Query`、
  `TransactWriteItems` 探针。
- runtime 表能查到本次测试身份的 conversation/event 记录。
- 锁屏隐藏、租户/商户切换重置和功能开关验收通过。
- 新 release 的 archive、manifest 和 checksum 相互一致。

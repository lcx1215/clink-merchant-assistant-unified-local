# Skill Marketplace 接口联调文档

## 1. 通用约定

服务名：

```text
clink-skill-marketplace
```

响应包装：

```json
{
  "code": 200,
  "msg": "success",
  "data": {}
}
```

时间格式：

```text
ISO-8601 UTC 字符串，例如 2026-07-09T10:00:00Z
```

鉴权说明：

- `/merchant/**`：需要后台登录态、租户上下文、商户上下文。
- `/public/**`：官网匿名接口，无登录态，需配置网关白名单、Redis 缓存和限流。
- `/internal/**`：内部服务或 Agent/CLI 上报使用，不给官网调用，不放官网白名单。

本期官网只调用 GET：

```text
GET /public/skills
GET /public/skills/{skillId}
GET /public/skills/download-url
GET /public/skills/copy-text
GET /public/skills/categories
```

## 2. 商户后台接口

鉴权：

- 所有 `/merchant/skills/**` 接口都需要后台登录态、租户上下文、商户上下文。
- 后端使用 `@SaCheckPermission` 校验菜单权限，权限标识如下。

| 接口 | 权限标识 | 说明 |
| --- | --- | --- |
| `GET /merchant/skills` | `portal:skillmarketplace:list` | 查询商户 Skill 列表 |
| `GET /merchant/skills/summary` | `portal:skillmarketplace:list` | 查询商户 Skill 顶部概览统计 |
| `GET /merchant/skills/{skillId}` | `portal:skillmarketplace:query` | 查询商户 Skill 详情 |
| `GET /merchant/skills/{skillId}/failure` | `portal:skillmarketplace:list` | 查询失败 Skill 的失败原因和修复建议 |
| `GET /merchant/skills/{skillId}/download` | `portal:skillmarketplace:download` | 下载已审核通过版本的输出 ZIP |
| `POST /merchant/skills` | `portal:skillmarketplace:add` | 上传并创建 Skill |
| `PUT /merchant/skills/{skillId}` | `portal:skillmarketplace:edit` | 编辑 Skill 元信息 |
| `POST /merchant/skills/{skillId}/publish` | `portal:skillmarketplace:publish` | 发布 Skill 到官网 |
| `POST /merchant/skills/{skillId}/unpublish` | `portal:skillmarketplace:publish` | 下架官网展示 |
| `DELETE /merchant/skills/{skillId}` | `portal:skillmarketplace:remove` | 删除 Skill |

### 2.1 查询 Skill 列表

```text
GET /merchant/skills
```

Query 参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| status | string | 否 | 过滤商户后台 Tab 状态：PUBLISHED、UPLOADED、POLISHING、READY、FAILED；不传表示 All |
| keyword | string | 否 | 按 name/summary 模糊过滤 |

参数放在 query string，不使用 requestBody，例如：

```text
GET /merchant/skills?status=PUBLISHED&keyword=PollyReach
```

响应 `data`：

```json
[
  {
    "skillId": "skl_rs",
    "name": "PollyReach",
    "category": "Communication",
    "versionId": "ver_rt",
    "versionNo": "v1.0.0",
    "versionNote": "Initial marketplace release.",
    "listStatus": "PUBLISHED",
    "reviewStatus": "READY",
    "publishStatus": "PUBLISHED",
    "publicDownloadCount": 8492,
    "usersCount": 1284,
    "updatedAt": "2026-07-09T10:00:00Z"
  }
]
```

字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| skillId | string | Skill ID |
| name | string | Skill 名称 |
| category | string | 分类 |
| versionId | string | 列表展示版本 ID。已发布 Skill 优先取当前公开版本；未发布/审核中回退最新版本 |
| versionNo | string | 列表展示版本号 |
| versionNote | string | 列表展示版本说明，可为空 |
| listStatus | string | 商户列表展示状态：PUBLISHED、UPLOADED、POLISHING、READY、FAILED。Published Tab 由 `publishStatus=PUBLISHED` 推导，其它 Tab 由 `reviewStatus` 推导 |
| reviewStatus | string | 审核/润色状态 |
| publishStatus | string | 发布状态 |
| publicDownloadCount | number | 官网/公开安装下载累计数 |
| usersCount | number | 公开使用用户数 |
| updatedAt | string | 更新时间 |

说明：

- 2.1 用于商户后台列表/表格首屏渲染，只返回行展示和操作必要字段。
- 前端表格可用 `category + versionNo + listStatus` 拼接 Skill 副标题，例如 `Communication / v1.0.0 / public`。
- `SKILL.md`、`fileTreeJson`、`overviewCardsJson`、版本列表等较大详情仍走 2.3 详情接口，避免列表接口过重。

### 2.2 查询 Skill 顶部概览统计

```text
GET /merchant/skills/summary
```

Query 参数：无。

响应 `data`：

```json
{
  "publishedSkillCount": 8,
  "usersCount": 2418
}
```

字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| publishedSkillCount | number | 当前商户未删除且已上架的 Skill 数量，口径为 `publishStatus=PUBLISHED` |
| usersCount | number | 当前商户已上架 Skill 的 `usersCount` 汇总，空值按 0 处理 |

说明：

- 该接口用于商户后台 Dashboard 顶部概览卡片，只统计当前登录商户和当前租户的数据。
- 已删除、未上架、审核中或审核失败的 Skill 不计入 `publishedSkillCount` 和 `usersCount`。

### 2.3 查询 Skill 详情

```text
GET /merchant/skills/{skillId}
```

Path 参数：

| 参数    | 类型   | 必填 | 说明     |
| ------- | ------ | ---- | -------- |
| skillId | string | 是   | Skill ID |

响应 `data`：

```json
{
  "skillId": "skl_rs",
  "name": "PollyReach",
  "category": "Communication",
  "summary": "AI phone calls with user-approved auto top-up.",
  "publisher": "merchant_001",
  "slug": "pollyreach",
  "reviewStatus": "READY",
  "publishStatus": "PUBLISHED",
  "latestVersionId": "ver_rt",
  "latestReadyVersionId": "ver_rt",
  "currentPublicVersionId": "ver_rt",
  "versionId": "ver_rt",
  "versionNo": "v1.0.0",
  "versionNote": "Initial marketplace release.",
  "polishTaskId": "psk_ru",
  "sourceBucket": "skill-marketplace-bucket",
  "sourceKey": "polish-skill/tasks/psk_ru/input/source.zip",
  "manifestBucket": "skill-marketplace-bucket",
  "manifestKey": "polish-skill/tasks/psk_ru/input/manifest.json",
  "verifiedPackageBucket": "skill-marketplace-bucket",
  "verifiedPackageKey": "polish-skill/tasks/psk_ru/output/polished-skill.zip",
  "installCommand": "clink skills install clinkpay/pollyreach",
  "installPrompt": "Install PollyReach",
  "tipsConfigJson": "{\"enabled\":true,\"amounts\":[\"$2\",\"$5\",\"$10\"],\"note\":\"Support the publisher.\"}",
  "publicDownloadCount": 12,
  "merchantDownloadCount": 3,
  "versions": [
    {
      "versionId": "ver_rt",
      "versionNo": "v1.0.0",
      "versionNote": "Initial marketplace release.",
      "polishTaskId": "psk_ru",
      "reviewStatus": "READY"
    }
  ]
}
```

### 2.4 查询 Skill 失败原因

```text
GET /merchant/skills/{skillId}/failure
```

Path 参数：

| 参数    | 类型   | 必填 | 说明     |
| ------- | ------ | ---- | -------- |
| skillId | string | 是   | Skill ID |

响应 `data`：

```json
{
  "skillId": "skl_rs",
  "versionId": "ver_rt",
  "taskId": "psk_ru",
  "failureReason": "Missing SKILL.md",
  "suggestion": "Add SKILL.md and upload again."
}
```

规则：

- 只允许当前商户、当前租户下的 Skill 查询。
- 只返回当前最新版本的失败信息；历史失败版本不通过该接口暴露。
- 只有 `reviewStatus = FAILED` 的 Skill 可以查询失败信息，非失败状态返回 `80100519`。
- 失败原因和修复建议来自 Agent/Polish result 消息落库字段，优先读取 `skill_version`，任务表字段作为兼容兜底。

### 2.5 下载 Skill 输出包

```text
GET /merchant/skills/{skillId}/download?versionId={versionId}
```

Path 参数：

| 参数    | 类型   | 必填 | 说明     |
| ------- | ------ | ---- | -------- |
| skillId | string | 是   | Skill ID |

Query 参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| versionId | string | 否 | 指定下载版本；不传时使用商户详情当前展示版本，优先 `currentPublicVersionId`，否则使用 `latestVersionId` |

响应：

```text
Content-Type: application/zip
Content-Disposition: attachment; filename=<verifiedPackageFileName>
```

规则：

- 该接口是商户后台接口，需要登录态、租户上下文、商户上下文和 `portal:skillmarketplace:download` 权限。
- 响应是 ZIP 二进制文件，不是 `R` JSON 包装。
- 只能下载当前商户、当前租户下的 Skill 版本。
- 只能下载 `reviewStatus = READY` 且 `verifiedPackageKey` 不为空的版本。
- `versionId` 不传时不会优先下载审核中的新版本；已发布 Skill 默认下载当前公开版本，未发布 Skill 默认下载最新版本。
- 文件名优先使用版本记录 `verifiedPackageFileName`，为空时回退 `polished-skill.zip`。

常见错误：

| code     | 说明                             |
| -------- | -------------------------------- |
| 80100505 | Skill 不存在或不属于当前商户     |
| 80100506 | 指定版本不存在或不属于当前 Skill |
| 80100507 | 版本未审核通过，不能下载         |
| 80100516 | 版本缺少 Agent 输出包路径        |

### 2.6 创建 Skill 并提交 Agent/Polish

```text
POST /merchant/skills
Content-Type: multipart/form-data
```

Form parts：

| Part     | 类型 | 必填 | 说明         |
| -------- | ---- | ---- | ------------ |
| file     | file | 是   | Skill ZIP 包 |
| metadata | json | 否   | Skill 元信息 |

`metadata` 示例：

```json
{
  "name": "PollyReach",
  "versionNo": "v1.0.0",
  "version": "v1.0.0",
  "versionNote": "Initial marketplace release.",
  "category": "Communication",
  "summary": "AI phone calls with user-approved auto top-up.",
  "publisher": "clinkpay",
  "slug": "pollyreach",
  "tipsEnabled": true,
  "tipAmounts": ["$2", "$5", "$10"],
  "tipNote": "Support the publisher.",
  "paymentMode": "CLINK",
  "forceValidation": false
}
```

响应 `data`：

```json
{
  "skillId": "skl_rs",
  "name": "PollyReach",
  "category": "Communication",
  "summary": "AI phone calls with user-approved auto top-up.",
  "publisher": "clinkpay",
  "slug": "pollyreach",
  "reviewStatus": "POLISHING",
  "publishStatus": "UNPUBLISHED",
  "latestVersionId": "ver_rt",
  "latestReadyVersionId": null,
  "currentPublicVersionId": null,
  "versionId": "ver_rt",
  "versionNo": "v1.0.0",
  "versionNote": "Initial marketplace release.",
  "polishTaskId": "psk_ru",
  "sourceBucket": "skill-marketplace-bucket",
  "sourceKey": "polish-skill/tasks/psk_ru/input/source.zip",
  "manifestBucket": "skill-marketplace-bucket",
  "manifestKey": "polish-skill/tasks/psk_ru/input/manifest.json",
  "verifiedPackageBucket": "skill-marketplace-bucket",
  "verifiedPackageKey": "polish-skill/tasks/psk_ru/output/polished-skill.zip",
  "installCommand": null,
  "installPrompt": null,
  "tipsConfigJson": "{\"enabled\":true,\"amounts\":[\"$2\",\"$5\",\"$10\"],\"note\":\"Support the publisher.\"}",
  "publicDownloadCount": 0,
  "merchantDownloadCount": 0,
  "versions": [
    {
      "versionId": "ver_rt",
      "versionNo": "v1.0.0",
      "versionNote": "Initial marketplace release.",
      "polishTaskId": "psk_ru",
      "reviewStatus": "POLISHING"
    }
  ]
}
```

新增响应字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| polishTaskId | string | 本次上传创建的 Agent/Polish 任务 ID |
| sourceBucket | string | 原始 ZIP 所在 OSS bucket |
| sourceKey | string | 原始 ZIP 所在 OSS object key |
| manifestBucket | string | `manifest.json` 所在 OSS bucket |
| manifestKey | string | `manifest.json` 所在 OSS object key |
| verifiedPackageBucket | string | Agent/Polish 通过后产物 ZIP 预期所在 OSS bucket |
| verifiedPackageKey | string | Agent/Polish 通过后产物 ZIP 预期所在 OSS object key |
| versionNote | string | 当前展示版本说明，可选；不传或为空不会影响上传审核流程 |
| versions[].versionNote | string | 版本列表中的版本说明 |
| versions[].polishTaskId | string | 版本对应的 Agent/Polish 任务 ID |

处理说明：

- 创建后会写 DynamoDB 三类数据：Skill、Version、Polish task。
- 原始 ZIP 和 manifest 上传 OSS。
- 同一租户商户下 Skill `name` 不允许重复，已逻辑删除的数据不参与重复判断；重复时返回 `80100517`。
- `publisher` 是官网公开 namespace，全局只能归属一个商户；同商户可以复用同一 `publisher` 发布多个 Skill，被其他商户占用时返回 `80100518`。
- 服务会计算原始 ZIP 的 SHA-256；同一租户商户已上传过相同 ZIP 内容时返回 `80100514`。
- Agent/Polish 继续沿用 `clink-platform` 的 OSS manifest 触发模式，服务不发送 request SQS 消息。
- 创建阶段尚未审核通过，`latestReadyVersionId`、`currentPublicVersionId`、`installCommand`、`installPrompt` 通常为 `null`。
- 成功创建不代表已发布，状态为 `POLISHING + UNPUBLISHED`。

### 2.7 修改 Skill

```text
PUT /merchant/skills/{skillId}
Content-Type: application/json
```

请求体：

```json
{
  "name": "PollyReach",
  "versionNote": "Updated release notes.",
  "category": "Communication",
  "summary": "Updated summary",
  "tipsEnabled": true,
  "tipAmounts": ["$2", "$5", "$10"],
  "tipNote": "Support the publisher.",
  "overviewCardsJson": "[{\"title\":\"Fast setup\",\"description\":\"Install from CLI\"}]",
  "paymentJson": "{\"mode\":\"CLINK\"}"
}
```

响应 `data`：同 Skill 详情。

说明：

- JSON 请求只更新商户可编辑元信息，不修改 ZIP 包，不创建新版本和新任务。
- `versionNote` 是可选字段；JSON 请求传入时更新当前展示版本说明，不传时保持不变。
- `name` 如果改成同一租户商户下另一个未删除 Skill 的名称，返回 `80100517`；保持当前 Skill 原名称不算重复。

如果修改页需要同时重新上传 ZIP，使用同一路径的 multipart 请求：

```text
PUT /merchant/skills/{skillId}
Content-Type: multipart/form-data
```

Form parts：

| Part | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| file | file | 否 | 修复后的 Skill ZIP 包；为空时等价于只更新元信息 |
| metadata | json | 否 | Skill 元信息；支持 `versionNo` 或 `version` 指定新版本号 |

`metadata` 示例：

```json
{
  "name": "PollyReach",
  "versionNo": "v1.0.1",
  "versionNote": "Fixed package after review feedback.",
  "category": "Communication",
  "summary": "Fixed package after review feedback.",
  "tipsEnabled": true,
  "tipAmounts": ["$2", "$5", "$10"],
  "tipNote": "Support the publisher.",
  "overviewCardsJson": "[{\"title\":\"Fast setup\",\"description\":\"Install from CLI\"}]",
  "paymentJson": "{\"mode\":\"CLINK\"}"
}
```

multipart 请求处理规则：

- 未传 `file` 时，只更新元信息。
- 传 `file` 时，新建 `skill_version` 和 `polish_skill_task`，重新上传 ZIP 和 manifest，状态进入 `POLISHING`。
- 同一租户商户下 Skill `name` 不允许重复，保持当前 Skill 原名称不算重复。
- 最新版本为 `FAILED` 且本次提交仍使用该失败版本号时，复用原 `versionId`，只新建新的 `polishTaskId`；旧失败任务仍保留在 `polish_skill_task` 表用于排查。
- 未传 `versionNo/version` 时，如果最新版本为 `FAILED` 且版本号未被非失败版本占用，则沿用该失败版本号；否则后端基于当前版本自动递增 patch 号，例如 `v1.0.0 -> v1.0.1`。
- `versionNote` 可选；重传 ZIP 时传入则写入本次版本，不传时保留复用失败版本的原说明。
- 指定的 `versionNo/version` 如果已被未删除且非 `FAILED` 的版本占用，返回 `80100509`；历史失败版本号不占用业务版本号。
- 同一商户已上传过完全相同 ZIP 内容且对应版本不是 `FAILED` 时返回 `80100514`；失败版本的包哈希允许修复重传。
- 已发布 Skill 重新上传 ZIP 时，`publishStatus` 和 `currentPublicVersionId` 保持不变，官网继续展示旧公开版本；新版本审核通过后需要再次发布才会切换官网版本。

### 2.8 发布 Skill 版本

```text
POST /merchant/skills/{skillId}/publish
Content-Type: application/json
```

请求体：

```json
{
  "versionId": "ver_rt"
}
```

响应 `data`：同 Skill 详情。

规则：

- `versionId` 必填。
- 只能发布 `reviewStatus = READY` 的版本。
- 重复发布当前同一个 version 会返回错误：版本已经发布。
- 发布后官网才可见。

### 2.9 下架 Skill

```text
POST /merchant/skills/{skillId}/unpublish
```

响应 `data`：同 Skill 详情。

规则：

- 下架只移除 public 可见性。
- 不清空 `currentPublicVersionId`。
- 不取消正在处理中的新版本审核任务。

### 2.10 删除 Skill

```text
DELETE /merchant/skills/{skillId}
```

响应：

```json
{
  "code": 200,
  "msg": "success",
  "data": null
}
```

说明：

- 当前为软删除，会将 Skill 主记录、该 Skill 下的版本记录和关联 Agent/Polish 任务一起标记 `is_deleted=1`。
- 删除后会下架 public 可见性。
- 删除不会物理删除 OSS/S3 中的 ZIP、manifest 和 Agent 输出文件，保留用于异步回调兜底和问题排查。

## 3. 官网接口

### 3.1 查询公开 Skill 列表

```text
GET /public/skills
```

Query 参数：

| 参数 | 类型 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- | --- |
| q | string | 否 | 空 | 顶部搜索框关键词，匹配 Skill 名称、发布者、分类；后端兼容匹配 summary |
| keyword | string | 否 | 空 | `q` 的兼容别名；同时传时优先使用 `q` |
| category | string | 否 | 空 | 分类下拉过滤，传分类值；空表示 All categories |
| publisher | string | 否 | 空 | 发布者下拉过滤，传 publisher；空表示 All publishers |
| sort | string | 否 | TOP | TOP、TRENDING、NEW |
| pageSize | integer | 否 | 20 | 最大 50 |
| cursor | string | 否 | 空 | 下一页游标，本期为 offset 字符串 |

排序说明：

| sort | 含义 | 排序字段 |
| --- | --- | --- |
| TOP | 总下载量 | `publicDownloadCount` desc。DynamoDB GSI 使用 `top_score` 投影，但业务口径是总下载量 |
| TRENDING | 近期下载量 | `recentPublicDownloadCount` desc。DynamoDB GSI 使用 `trending_score` 投影，但业务口径是近期下载量 |
| NEW | 最新上线 | `publishedAt` desc |

请求示例：

```text
GET /public/skills?category=Communication&sort=TOP&pageSize=20
```

响应 `data`：

```json
{
  "items": [
    {
      "skillId": "skl_rs",
      "merchantId": "merchant_001",
      "name": "PollyReach",
      "publisher": "clinkpay",
      "category": "Communication",
      "summary": "AI phone calls with user-approved auto top-up.",
      "versionNo": "v1.0.0",
      "verified": true,
      "capabilitiesJson": "[\"Outbound calls\",\"Auto top-up\"]",
      "publicDownloadCount": 8492,
      "recentPublicDownloadCount": 384,
      "usersCount": 1284,
      "publishedAt": "2026-07-09T10:00:00Z",
      "tipsConfigJson": "{\"enabled\":true,\"amounts\":[\"$2\",\"$5\",\"$10\"],\"note\":\"Support the publisher.\"}"
    }
  ],
  "nextCursor": "20",
  "pageSize": 20,
  "sort": "TOP"
}
```

列表字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| skillId | string | Skill ID，详情页使用 `GET /public/skills/{skillId}` |
| merchantId | string | 商户 ID，前端用于卡片关联商户上下文 |
| name | string | Skill 名称 |
| publisher | string | 发布者展示名 |
| category | string | 分类 |
| summary | string | 卡片摘要 |
| versionNo | string | 当前公开版本号 |
| verified | boolean | 官网只返回已审核通过并已发布的 Skill，因此固定为 true |
| capabilitiesJson | string | 能力标签 JSON 字符串，前端解析后渲染 capability chips |
| publicDownloadCount | number | 总下载量，用于 TOP |
| recentPublicDownloadCount | number | 近期下载量，用于 TRENDING |
| usersCount | number | 用户数 |
| publishedAt | string | 上线时间，用于 NEW |
| tipsConfigJson | string | Tips 配置 JSON 字符串，用于渲染 CLI tips 标识 |

可见性规则：

- 只返回 `publishStatus = PUBLISHED`。
- 只返回 `reviewStatus = READY`。
- 必须有 `currentPublicVersionId`。
- 软删除数据不返回。

缓存：

- Redis key 由 query 参数组成。
- 默认 TTL 60 秒。
- Redis 异常时回源 DynamoDB。

### 3.2 查询公开 Skill 详情

```text
GET /public/skills/{skillId}
```

Path 参数：

| 参数    | 类型   | 必填 | 说明     |
| ------- | ------ | ---- | -------- |
| skillId | string | 是   | Skill ID |

响应 `data`：

```json
{
  "skillId": "skl_rs",
  "publisher": "clinkpay",
  "slug": "pollyreach",
  "name": "PollyReach",
  "category": "Communication",
  "summary": "AI phone calls with user-approved auto top-up.",
  "version": "v1.0.0",
  "currentPublicVersionId": "ver_rt",
  "installCommand": "clink skills install clinkpay/pollyreach",
  "installPrompt": "Install PollyReach",
  "overviewCardsJson": "[{\"title\":\"Fast setup\",\"description\":\"Install from CLI\"}]",
  "tipsConfigJson": "{\"enabled\":true,\"amounts\":[\"$2\",\"$5\",\"$10\"],\"note\":\"Support the publisher.\"}",
  "skillMd": "# PollyReach\n\nInstall and configure...",
  "skillMdBucket": "skill-marketplace-bucket",
  "skillMdKey": "polish-skill/tasks/psk_ru/output/SKILL.md",
  "fileTreeJson": "[{\"path\":\"SKILL.md\",\"type\":\"file\"}]",
  "paymentJson": "{\"mode\":\"CLINK\"}",
  "packageSizeBytes": 45678,
  "publicDownloadCount": 12,
  "usersCount": 8,
  "publishedAt": "2026-07-09T10:00:00Z"
}
```

说明：

- `tips-config` 不单独提供接口，放在 list/detail 的 `tipsConfigJson`。
- `SKILL.md` 内容优先返回 `skillMd`；如果只返回 bucket/key，前端可按后续文件展示方案处理。
- `packageSizeBytes` 是 Agent 审核后最终 ZIP 大小，服务端在消费 SUCCESS 时从 OSS `result.json` 落库，详情接口不会实时查询 OSS。
- 未发布、审核未通过、已删除时返回 `data = null`。

缓存：

- 默认 TTL 300 秒。
- Redis 异常时回源 DynamoDB。

### 3.3 获取已上架 Skill 包下载链接

```text
GET /public/skills/download-url?publisher={publisher}&skillName={skillName}&versionNo={versionNo}
```

鉴权：

- 无登录态，官网游客可以访问。
- 该接口需要放入 gateway 白名单，并在网关侧做请求限流。

Query 参数：

| 参数 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| publisher | string | 是 | 公开 publisher namespace，全局唯一归属一个商户 |
| skillName | string | 是 | Skill 展示名称，同一商户下唯一 |
| versionNo | string | 否 | 指定下载版本号；不传时取该 Skill 当前最新上架版本，即 `currentPublicVersionNo` |

响应 `data`：

```json
{
  "downloadUrl": "https://s3.example.com/polish-skill/tasks/psk_ru/output/polished-skill.zip?...",
  "expireSeconds": 600,
  "fileName": "PollyReach_agent-payment.zip",
  "sizeBytes": 45678
}
```

规则：

- 仅允许当前已上架的 Skill 获取预签名下载链接，即 `publishStatus = PUBLISHED`、`reviewStatus = READY` 且 `currentPublicVersionId` 不为空。
- 后端通过 `publisher + skillName` 在已上架 Skill 中精确定位；`publisher` 作为公开 namespace 必须全局唯一归属一个商户。
- `versionNo` 不传时，后端固定使用 `currentPublicVersionId`，不会下载正在审核中的 `latestVersionId`。
- 显式传 `versionNo` 时，版本号必须等于 `currentPublicVersionNo`；不能通过指定版本号下载待发布版本。
- 返回的是 S3/OSS 私有对象预签名链接，默认有效期 600 秒，配置项为 `skill-marketplace.download.presigned-url-ttl-seconds`。
- 接口使用 `@RepeatSubmit` 防止前端重复点击短时间内反复生成链接。

常见错误：

| code | 说明 |
| --- | --- |
| 80100506 | 指定版本不存在或不属于当前 Skill |
| 80100507 | 指定版本不是 READY |
| 80100515 | Skill 未上架、publisher/skillName 未匹配，或指定版本号不是当前公开版本，不能生成下载链接 |
| 80100516 | 版本缺少 Agent 输出包路径 |

### 3.4 获取官网复制文案

```text
GET /public/skills/copy-text
```

鉴权：

- 无登录态，官网游客可以访问。
- 该接口需要放入 gateway 白名单，并在网关侧做请求限流。

Query 参数：无。

响应 `data`：

```json
{
  "text": "Install this skill from Clink Marketplace."
}
```

字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| text | string | 官网复制按钮使用的英文文案，来自 Nacos `skill-marketplace.public-copy.text` |

规则：

- 复制文案只支持英文，不需要 `lang` 参数。
- 文案随时可能调整，不落库，由 Nacos 动态配置。
- Nacos 未配置时返回空字符串。

### 3.5 获取官网目录分类

```text
GET /public/skills/categories
```

鉴权：

- 无登录态，官网游客可以访问。
- 该接口需要放入 gateway 白名单，并在网关侧做请求限流。

Query 参数：无。

响应 `data`：

```json
[
  {
    "code": "Integrations",
    "name": "Integrations",
    "sort": 1
  },
  {
    "code": "Automation",
    "name": "Automation",
    "sort": 2
  }
]
```

字段说明：

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| code | string | 分类编码，前端作为 `GET /public/skills?category={code}` 的筛选值 |
| name | string | 分类展示名称，本期只返回英文 |
| sort | number | 展示顺序，从小到大 |

默认目录：

| sort | code/name     |
| ---- | ------------- |
| 1    | Integrations  |
| 2    | Automation    |
| 3    | Research      |
| 4    | Development   |
| 5    | Productivity  |
| 6    | Communication |
| 7    | Creative      |
| 8    | Knowledge     |
| 9    | Agents        |
| 10   | Operations    |
| 11   | Security      |
| 12   | Finance       |
| 13   | Lifestyle     |
| 14   | Other         |

规则：

- 分类目录只支持英文，不需要 `lang` 参数。
- Nacos 未配置分类时使用代码内置默认 14 个分类。
- Nacos 配置了分类时以后端配置为准，并按 `sort` 升序返回。
- `code` 或 `name` 为空的配置行会被忽略，避免错误配置影响官网整体访问。

## 4. Internal 接口

鉴权：

- `/internal/**` 不配置商户后台菜单权限。
- 该类接口只允许内部服务、Agent/CLI 或网关可信来源调用，不给官网调用，不放官网白名单。

### 4.1 上报 public download

```text
POST /internal/skills/{skillId}/metrics/public-download
Content-Type: application/json
```

请求体：

```json
{
  "source": "AGENT_CLI",
  "agentId": "agent_xxx"
}
```

请求体可以为空；为空时只记录一次下载/安装成功。

响应：

```json
{
  "code": 200,
  "msg": "success",
  "data": null
}
```

处理规则：

- 只允许已发布且 READY 的 Skill 上报 public download。
- 每次合法上报会增加：
  - `skill_marketplace_skill.public_download_count`
  - `skill_marketplace_skill.top_score`
  - `skill_marketplace_metric_daily.public_download_count`
- 本期弱幂等，不强制 requestId 去重。

## 5. OSS Manifest 与 SQS Result

### 5.1 Agent/Polish OSS Manifest

上传 Skill 后，服务会把下面的任务描述写入 OSS 的 `manifest.json`。Agent/Polish 继续沿用 `clink-platform` 的对象存储扫描触发模式，本服务不发送 request SQS 消息，也不需要配置 `skill-marketplace.sqs.polish-request-queue`。

`manifest.json` 完全保持 `clink-platform` 结构，不增加 Marketplace 字段。`skillId`、`versionId`、`category`、`summary`、`tips`、`payment` 等信息不写入 OSS manifest；其中 tips/payment 保留在本服务 DynamoDB 记录中，install command/prompt 由服务端按 Skill 信息生成，Agent 成功后的 `result.json` 只回传最终包和 Agent 派生展示元数据。

manifest 示例：

```json
{
  "schemaVersion": "polish-skill-input.v1",
  "taskId": "psk_ru",
  "tenantId": "tenant_001",
  "merchantId": "merchant_001",
  "displayName": "PollyReach",
  "displayNameSource": "file_name",
  "originalFileName": "pollyreach.zip",
  "fileSizeBytes": 12345,
  "source": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/input/source.zip",
    "fileName": "pollyreach.zip",
    "sha256": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
    "sizeBytes": 12345
  },
  "output": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/output/polished-skill.zip",
    "fileName": "PollyReach_agent-payment.zip"
  },
  "result": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/output/result.json"
  },
  "failureMessage": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/output/failure-message.json"
  },
  "requestedOutput": {
    "target": "agent-payment-skill",
    "outputFileName": "PollyReach_agent-payment.zip"
  },
  "createdAt": "2026-07-09T10:00:00Z"
}
```

### 5.2 Agent/Polish Result

消费队列：

```yaml
skill-marketplace-review-result-queue-topic
```

`clink-skill-marketplace.yml` 只需要打开消费开关：

```yaml
skill-marketplace:
  sqs:
    consume-enabled: true
```

本服务固定监听 Skill Marketplace 审核结果逻辑队列 `skill-marketplace-review-result-queue-topic`，`clink-common-aws-sqs` 会按 active profile 自动加环境前缀；test 环境实际监听 `test-skill-marketplace-review-result-queue-topic`。是否启用消费者由 `skill-marketplace.sqs.consume-enabled` 控制。不能复用 `skill-integration-agent-queue-topic` 或 `platform-merchant-metrics-data-sync-queue-topic`，前者是 Agent Integration 自身队列，后者是商户指标同步队列。

Result 消息只承载审核终态、商户归属和意见；`skillId/versionId` 已在本服务创建任务时写入 DynamoDB，`output/result/failureMessage` 路径已写入 OSS manifest，不需要 Agent 通过 SQS 再回传。

成功消息：

```json
{
  "taskId": "psk_ru",
  "tenantId": "tenant_001",
  "merchantId": "merchant_001",
  "status": "SUCCESS",
  "agentRunId": "run_xxx",
  "completedAt": "2026-07-09T10:05:00Z"
}
```

发送成功消息前，Agent 必须把最终 ZIP 和 `result.json` 写入 manifest 中的 `output` 和 `result` 路径。`result.json` 示例：

```json
{
  "schemaVersion": "skill-marketplace-polish-result/v1",
  "taskId": "psk_ru",
  "status": "SUCCESS",
  "output": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/output/polished-skill.zip",
    "fileName": "PollyReach_agent-payment.zip",
    "sizeBytes": 45678
  },
  "capabilitiesJson": ["Outbound calls", "Auto top-up"],
  "overviewCardsJson": [
    {
      "title": "Fast setup",
      "description": "Install from CLI"
    }
  ],
  "skillMd": {
    "bucket": "skill-marketplace-bucket",
    "key": "polish-skill/tasks/psk_ru/output/SKILL.md",
    "content": "# PollyReach\n\nInstall and configure..."
  },
  "fileTreeJson": {
    "totalFiles": 8,
    "items": [
      {
        "path": "SKILL.md",
        "name": "SKILL.md",
        "type": "file",
        "sizeBytes": 20480
      }
    ]
  }
}
```

`result.json` 字段说明：

| 字段 | 类型 | 必填 | 说明 |
| --- | --- | --- | --- |
| schemaVersion | string | 否 | 结果文件版本，建议传 `skill-marketplace-polish-result/v1` |
| taskId | string | 否 | 如果传，必须和 SQS 消息 `taskId` 一致 |
| status | string | 否 | 如果传，必须是 `SUCCESS` |
| output.bucket | string | 否 | 最终 ZIP bucket；为空时使用 manifest 预分配 bucket |
| output.key | string | 否 | 最终 ZIP key；为空时使用 manifest 预分配 key |
| output.fileName | string | 否 | 最终 ZIP 文件名；为空时使用 manifest 预分配文件名 |
| output.sizeBytes | number | 是 | Agent 改写后最终 ZIP 大小；官网展示大小来自该值，不实时查 OSS |
| capabilitiesJson | array/object/string | 否 | 能力标签，服务端会压缩为 DynamoDB JSON 字符串 |
| overviewCardsJson | array/object/string | 否 | overview cards，服务端会压缩为 DynamoDB JSON 字符串 |
| skillMd.bucket | string | 否 | `SKILL.md` 对象 bucket |
| skillMd.key | string | 否 | `SKILL.md` 对象 key |
| skillMd.content | string | 否 | `SKILL.md` 内容，优先用于官网详情页展示 |
| fileTreeJson | object/array/string | 否 | 文件树，服务端会压缩为 DynamoDB JSON 字符串 |

说明：

- `installCommand` 和 `installPrompt` 不由 Agent result.json 回传；服务端按 `publisher/slug/name` 生成，格式为 `clink skills install {publisher}/{slug}` 和 `Install {name} from Clink.`。
- `tipsConfigJson` 和 `paymentJson` 不由 Agent result.json 回传；这两个字段使用商户创建或编辑 Skill 时已经保存到 DynamoDB 的配置。
- 即使 result.json 误带 `installCommand`、`installPrompt`、`tipsConfigJson` 或 `paymentJson`，服务端也不会用它们覆盖 DynamoDB/本地生成值。

失败消息：

```json
{
  "taskId": "psk_ru",
  "tenantId": "tenant_001",
  "merchantId": "merchant_001",
  "status": "FAILED",
  "agentRunId": "run_xxx",
  "failureReason": "Missing SKILL.md",
  "suggestion": "Add SKILL.md and upload again.",
  "completedAt": "2026-07-09T10:05:00Z"
}
```

消费规则：

- SQS result 消息只携带 `taskId`、`tenantId`、`merchantId`、`status`、审核意见和可选追踪字段；`skillId/versionId/output/marketplace` 不由 Agent 回传。
- `taskId`、`tenantId`、`merchantId` 和 `status` 必填；`agentRunId`、`failureReason`、`suggestion`、`completedAt` 可选。
- Skill/Version 路由从本服务 `polish_skill_task` 反查；消费时会先校验任务归属的 `tenantId + merchantId`，不匹配按无效 result 处理且不推进状态。
- SUCCESS 时读取一次 `result.json`，把最终包大小和 Agent 派生展示元数据写入 version；install command/prompt 由服务端生成，tips/payment 不从 result 覆盖。
- 只接受 `SUCCESS` 和 `FAILED`。
- terminal task 重复消息不再推进。
- SQS 成功只代表审核通过，不自动发布。
- 官网 list/detail 不查询 OSS；发布后读取的是 DynamoDB public snapshot，外层再走 Redis 缓存。
- 消费失败不 ack，交给 SQS retry/DLQ。

## 6. Gateway/Nacos 配置

以下是 test 环境需要在 gateway Nacos 中追加的配置片段。当前测试环境 `clink-gateway.yml` 还没有 `clink-skill-marketplace` 路由；`clink-gateway-path-mapping.yml` 也没有 skill 相关操作日志映射。

### 6.1 `clink-gateway.yml`

`security.ignore.whites` 只放行官网匿名 GET 路径，不放行商户后台路径：

```yaml
security:
  ignore:
    whites:
      - /public/skills
      - /public/skills/**
      # 如果测试环境白名单不支持通配符覆盖子路径，需要显式增加：
      - /public/skills/copy-text
      - /public/skills/categories
```

`spring.cloud.gateway.routes` 追加后台和官网路由：

```yaml
spring:
  cloud:
    gateway:
      routes:
        - id: clink-skill-marketplace
          uri: lb://clink-skill-marketplace
          predicates:
            - Path=/prod-api/skill-marketplace/**
          filters:
            - StripPrefix=2

        - id: clink-skill-marketplace-public
          uri: lb://clink-skill-marketplace
          predicates:
            - Path=/public/skills, /public/skills/**
          filters:
            - StripPrefix=0
```

说明：

- 商户后台实际访问 `/prod-api/skill-marketplace/merchant/skills/**`，网关剥离 `/prod-api/skill-marketplace` 后转发到服务内路径。
- 官网实际访问 `/public/skills/**`，路径不剥离，保持和接口文档一致。

### 6.2 `sentinel-clink-gateway.json`

为官网匿名路由追加网关限流规则：

```json
{
  "resource": "clink-skill-marketplace-public",
  "count": 100,
  "grade": 1,
  "limitApp": "default",
  "strategy": 0,
  "controlBehavior": 0
}
```

`count` 是 QPS，test 环境可以先按 100 配置，后续按官网压测和真实流量调整。

### 6.3 `clink-skill-marketplace.yml`

新增官网复制文案和目录分类配置：

```yaml
skill-marketplace:
  public-copy:
    text: 'Install this skill from Clink Marketplace.'
  categories:
    - code: Integrations
      name: Integrations
      sort: 1
    - code: Automation
      name: Automation
      sort: 2
    - code: Research
      name: Research
      sort: 3
    - code: Development
      name: Development
      sort: 4
    - code: Productivity
      name: Productivity
      sort: 5
    - code: Communication
      name: Communication
      sort: 6
    - code: Creative
      name: Creative
      sort: 7
    - code: Knowledge
      name: Knowledge
      sort: 8
    - code: Agents
      name: Agents
      sort: 9
    - code: Operations
      name: Operations
      sort: 10
    - code: Security
      name: Security
      sort: 11
    - code: Finance
      name: Finance
      sort: 12
    - code: Lifestyle
      name: Lifestyle
      sort: 13
    - code: Other
      name: Other
      sort: 14
```

说明：

- `public-copy.text` 是官网复制按钮使用的英文文案，可直接通过 Nacos 调整。
- `categories` 不配置时服务会返回内置默认 14 个分类；配置后以 Nacos 为准。

### 6.4 `clink-gateway-path-mapping.yml`

为后台操作日志追加路径映射，供 gateway + log-fusion 记录操作模块和资源 ID：

```yaml
log-system-mapping:
  mappings:
    - path: '/prod-api/skill-marketplace/merchant/skills'
      displayName: 'Skill Marketplace Management'
      resourceId: 'skillId'
```

## 7. 前端联调注意事项

- 官网不要调用任何 POST。
- 官网详情页使用 `GET /public/skills/{skillId}`，不是 `publisher + slug`。
- 官网复制文案使用 `GET /public/skills/copy-text`，文案来自 Nacos，只返回英文。
- 官网目录使用 `GET /public/skills/categories`，`code` 可直接作为列表接口 `category` 查询值。
- 官网下载 Skill 包预签名链接使用 `GET /public/skills/download-url?publisher={publisher}&skillName={skillName}`，不需要登录态，不调用商户后台路径。
- `tipsConfigJson`、`overviewCardsJson`、`fileTreeJson`、`paymentJson` 当前是 JSON 字符串，前端需要按 JSON 解析。
- 商户创建接口是 multipart，`metadata` 用 JSON part 传。
- 商户 publish 前需要等版本 `reviewStatus = READY`。
- 下架不会取消审核中的版本，列表里仍可能看到 `reviewStatus = POLISHING`。
- TOP 展示总下载量，TRENDING 展示近期下载量。

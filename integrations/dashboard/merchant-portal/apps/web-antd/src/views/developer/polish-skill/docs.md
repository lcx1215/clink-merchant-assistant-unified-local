商户 Dashboard → Developers → Polish Skill。商户上传 skill ZIP，平台异步润色为支持 Agent Payment 的新版包。服务：clink-platform。

---

接入说明项值Base URL（测试环境） https://dashboard.clinkbill.dev/prod-api/platform 模块基础路径 /polish_skill/tasks 编码 UTF-8 鉴权 sa-token（见下）认证 Header（每个请求必带）Header 必填说明 Authorization 是 Bearer <token>，登录获取 clientid 是与 token 配对的客户端 ID；与 token 内 clientid 不一致返回 401 Content-Type 视接口 multipart/form-data（上传）/ application/json（改名）租户 tenantId、商户 merchantId 由 token 解析，不在参数中传。所需权限点（角色须具备）：portal:polishskill:list / add / edit / download。统一响应结构普通接口返回 R<T>：{ "code": 200, "msg": "操作成功", "data": { } } 分页接口返回 TableDataInfo<T>：{ "code": 200, "msg": "查询成功", "rows": [ ], "total": 42 } code 含义 200 成功 401 未认证 / token 与 clientid 不匹配 403 无权限（缺少 portal:polishskill:\*）8010xxxx PolishSkill 业务错误（见末尾错误码表）500 系统错误下载接口直接返回 application/zip 二进制流，不走 R<T> 包装。

---

1. 任务列表 GET /polish_skill/tasks/list 权限 portal:polishskill:list Query 参数参数类型必填说明 skillName string 否展示名模糊查询 status string 否 PROCESSING / SUCCESS / FAILED pageNum int 否页码，默认 1 pageSize int 否每页条数，默认 10 Request GET /polish_skill/tasks/list?status=PROCESSING&pageNum=1&pageSize=10 Authorization: Bearer eyJhbGci... clientid: e5cd7e4891bf95d1d19206ce24a7b32e Response { "code": 200, "msg": "查询成功", "rows": [ { "taskId": "psk_fp3ze84l1sbo", "sourceTaskId": null, "skillName": "pollyreach&clink-skill", "status": "PROCESSING", "createTime": "2026-06-14 12:22:00", "originalFileName": "pollyreach&clink-skill.zip", "fileSizeBytes": 15390, "outputFileName": "pollyreach&clink-skill_agent-payment.zip", "outputSizeBytes": null, "completedTime": null } ], "total": 1 }

---

2. 创建任务（上传 / 重新上传）POST /polish_skill/tasks 权限 portal:polishskill:add · multipart/form-data Body 参数参数类型必填说明 file file 是单个 ZIP，≤ 10 MB，仅 .zip sourceTaskId string 否重新上传时传来源失败任务 ID，沿用其展示名；新建不传 Request POST /polish_skill/tasks Authorization: Bearer eyJhbGci... clientid: e5cd7e4891bf95d1d19206ce24a7b32e Content-Type: multipart/form-data

file=@my-skill.zip sourceTaskId=psk_fp44vx6jlp9y # 可选 Response { "code": 200, "msg": "操作成功", "data": { "taskId": "psk_fq01abc2de3f", "sourceTaskId": null, "skillName": "my-skill", "status": "PROCESSING", "createTime": "2026-06-15 10:30:00", "originalFileName": "my-skill.zip", "fileSizeBytes": 20480, "outputFileName": null, "outputSizeBytes": null, "completedTime": null } } 校验错误：未传文件 → 80100401；非 zip → 80100402；超 10MB → 80100403；sourceTaskId 不存在 → 80100404。

---

3. 修改展示名 PUT /polish_skill/tasks/{taskId}/name 权限 portal:polishskill:edit · application/json Path：taskId 任务 ID Body 字段类型必填说明 skillName string 是新展示名 Request PUT /polish_skill/tasks/psk_fp3ze84l1sbo/name Authorization: Bearer eyJhbGci... clientid: e5cd7e4891bf95d1d19206ce24a7b32e Content-Type: application/json

{ "skillName": "我的支付技能" } Response { "code": 200, "msg": "操作成功", "data": null } 仅改展示名，不触发重新润色、不改状态。任务不存在 → 80100409。

---

4. 失败详情 GET /polish_skill/tasks/{taskId}/failure 权限 portal:polishskill:list Path：taskId（仅 FAILED 任务可读）Response { "code": 200, "msg": "操作成功", "data": { "taskId": "psk_fp44vx6jlp9y", "failureReason": "技能配置缺少 payment 字段", "suggestion": "请补充 payment 配置后重新上传" } } 非 FAILED 任务调用 → 80100406。

---

5. 下载结果 GET /polish_skill/tasks/{taskId}/download 权限 portal:polishskill:download Path：taskId（仅 SUCCESS 任务可下载）Response：二进制流 HTTP/1.1 200 OK Content-Type: application/zip Content-Disposition: attachment; filename="my-skill_agent-payment.zip"

<binary>
非 SUCCESS → 80100407；产物文件丢失 → 80100408。

---

6. 内部回调（worker → 平台，非商户接口）POST /internal/polish_skill/tasks/{taskId}/result 无 sa-token 鉴权，仅供内部调用。⚠️ 网关必须屏蔽商户侧对 /internal/\*\* 的访问，否则可跨租户篡改任务。BodyPolishSkillTaskResultBo 字段类型说明 schemaVersion string 协议版本 taskId string 任务 ID（须与路径一致）status string success / failed output object 成功产物 { bucket, key, fileName, sha256, sizeBytes }；bucket/key 留空则保留平台预置值 error object 失败 { code, failureMessageKey } failureReason string 失败原因（展示给商户）suggestion string 处理建议 completedAt string(ISO-8601) 完成时间行为：按 taskId 幂等更新，仅 PROCESSING 任务可被翻转为 SUCCESS/FAILED；已是终态不再变更。响应 R<Void>。

---

数据结构 PolishSkillTaskVo 字段类型说明 taskId string 任务 ID sourceTaskId string 来源任务 ID（重新上传时），否则 null skillName string 展示名 status string PROCESSING / SUCCESS / FAILED createTime datetime 创建时间 originalFileName string 上传原始文件名 fileSizeBytes long 上传大小（字节）outputFileName string 输出文件名 outputSizeBytes long 输出大小（未完成 null）completedTime datetime 完成时间（未完成 null）PolishSkillFailureVo 字段类型说明 taskId string 任务 ID failureReason string 失败原因 suggestion string 处理建议

---

错误码表 R.code 为下列值，R.msg 为对应文案（随 Accept-Language 返回中/英）。code 文案（中 / en）触发场景 200 成功 / OK 请求成功 401 客户端ID与Token不匹配缺少 / 错误的 token 或 clientid 403 没有访问权限角色缺少 portal:polishskill:\* 500 系统错误 / system error 未预期的服务端异常 80100401 请上传 skill 文件 / Please upload a skill file 创建任务未传 file 80100402 文件格式不支持，请上传 ZIP 文件 / Unsupported file format. Please upload a ZIP file 上传非 zip 80100403 文件超过 10 MB… / The file exceeds 10 MB…文件超限 80100404 来源失败任务不存在 / The source failed task does not exist sourceTaskId 无效 80100405 技能名称不能为空 / Skill name cannot be empty 改名传空 80100406 仅失败任务可查看失败信息 / Only failed tasks can show failure information 对非 FAILED 任务查失败详情 80100407 仅成功任务可下载结果文件 / Only successful tasks can download result files 对非 SUCCESS 任务下载 80100408 结果文件不存在 / The result file does not exist 产物丢失 80100409 PolishSkill 任务不存在 / PolishSkill task does not exist taskId 不存在或非本商户 80100410 PolishSkill 任务 ID 不匹配 / PolishSkill task ID does not match 回调 taskId 与路径不符 80100411 PolishSkill 存储桶未配置 / PolishSkill storage bucket is not configured 缺 OSS bucket 配置 80100412 创建 PolishSkill 任务失败 / Failed to create PolishSkill task 创建时存储/系统异常

---

附：worker 协作契约（非 HTTP）润色 worker clink-skill-integration-agent 不提供 HTTP 接口，通过 OSS + SQS 协作：平台写 polish-skill/tasks/{taskId}/input/{source.zip, manifest.json}（状态 PROCESSING）→ S3 事件触发 SQS → worker 消费润色 → 写 output/{polished-skill.zip, result.json} → 平台读 result.json 翻转状态（或经第六节回调）。桶 {env}-clink-skill-agent（us-west-2）。部署细节见《PolishSkill 方案设计》。

/**
 * 商户列表展示状态
 * PUBLISHED 已发布 / UPLOADED 已上传 / POLISHING 润色中 / READY 待发布 / FAILED 失败
 */
export type MarketplaceSkillStatus =
  | 'FAILED'
  | 'POLISHING'
  | 'PUBLISHED'
  | 'READY'
  | 'UPLOADED';

/** 商户 Skill 列表项 (GET /merchant/skills) */
export interface MerchantSkillListItem {
  /** 分类 */
  category: string;
  /** 商户列表展示状态 */
  listStatus: MarketplaceSkillStatus;
  /** Skill 名称 */
  name: string;
  /** 官网/公开安装下载累计数 */
  publicDownloadCount: null | number;
  /** 发布状态 */
  publishStatus: string;
  /** 审核/润色状态 */
  reviewStatus: string;
  /** Skill ID */
  skillId: string;
  /** 更新时间 */
  updatedAt: string;
  /** 公开使用用户数 */
  usersCount: null | number;
  /** 列表展示版本 ID(已发布优先取当前公开版本, 否则回退最新版本) */
  versionId: string;
  /** 列表展示版本号 */
  versionNo: string;
}

/** 顶部概览统计 (GET /merchant/skills/summary) */
export interface MerchantSkillSummary {
  /** 已发布 Skill 数量 */
  publishedSkillCount: number;
  /** 公开使用用户数 */
  usersCount: number;
}

/** 商户 Skill 列表查询参数 (query string) */
export interface MerchantSkillListQuery {
  /** 按 name/summary 模糊过滤 */
  keyword?: string;
  /** 过滤商户后台 Tab 状态; 不传表示 All */
  status?: MarketplaceSkillStatus;
}

/** 创建 Skill 的 metadata (multipart 的 json part) */
export interface MerchantSkillCreateMeta {
  /** 分类 */
  category?: string;
  /** 是否只执行现有支付能力校验; 当前上传入口固定走接入支付流程 */
  forceValidation?: boolean;
  /** Skill 名称 */
  name?: string;
  /** 市场简介 */
  summary?: string;
  /** 建议小费金额 */
  tipAmounts?: string[];
  /** 公开小费说明 */
  tipNote?: string;
  /** 是否开启 Tips */
  tipsEnabled?: boolean;
  /** 版本号 */
  versionNo?: string;
  /** 版本说明 */
  versionNote?: string;
}

/** 商户 Skill 详情 (GET /merchant/skills/{skillId}) 关注前端编辑用到的字段 */
export interface MerchantSkillDetail {
  /** 分类 */
  category: string;
  /** 当前公开版本 ID */
  currentPublicVersionId?: null | string;
  /** 安装命令 */
  installCommand?: null | string;
  /** 安装提示 */
  installPrompt?: null | string;
  /** 最新审核通过版本 ID */
  latestReadyVersionId?: null | string;
  /** 最新版本 ID */
  latestVersionId?: null | string;
  /** 商户下载累计数 */
  merchantDownloadCount?: null | number;
  /** Skill 名称 */
  name: string;
  /** Agent 处理后生成的 Overview 卡片 JSON 字符串 */
  overviewCardsJson: null | string;
  /** 当前展示版本对应的 Agent/Polish 任务 ID(查询失败详情用) */
  polishTaskId: null | string;
  /** 发布状态 */
  publishStatus?: null | string;
  /** 官网/公开安装下载累计数 */
  publicDownloadCount?: null | number;
  /** 发布者 namespace */
  publisher?: null | string;
  /** 审核/润色状态 */
  reviewStatus?: null | string;
  /** Skill ID */
  skillId: string;
  /** 官网 slug */
  slug?: null | string;
  /** 市场简介 */
  summary: string;
  /** Tips 配置 JSON 字符串, 前端需解析 */
  tipsConfigJson: null | string;
  /** 当前展示版本 ID */
  versionId?: null | string;
  /** 当前展示版本说明 */
  versionNote?: null | string;
  /** 列表展示版本号 */
  versionNo: string;
  /** 版本列表 */
  versions?: MerchantSkillVersion[];
}

/** overviewCardsJson 解析后的卡片 */
export interface OverviewCard {
  description?: string;
  title?: string;
}

/** 商户 Skill 版本列表项 */
export interface MerchantSkillVersion {
  /** 版本对应的 Agent/Polish 任务 ID */
  polishTaskId?: null | string;
  /** 审核/润色状态 */
  reviewStatus?: null | string;
  /** 版本 ID */
  versionId: string;
  /** 版本说明 */
  versionNote?: null | string;
  /** 版本号 */
  versionNo: string;
}

/** 失败 Skill 详情 (GET /merchant/skills/{skillId}/failure) */
export interface PolishSkillTaskFailure {
  /** 问题所在文件或配置 */
  detectedIn?: null | string;
  /** 失败检查项 code */
  failedCheck?: null | string;
  /** 失败原因 */
  failureReason: null | string;
  /** 修复步骤 */
  fixSteps?: null | string[];
  /** 失败对发布的影响 */
  impact?: null | string;
  /** 下一步操作 */
  nextStep?: null | string;
  /** Agent 审核运行 ID */
  reviewRunId?: null | string;
  /** Skill ID */
  skillId?: string;
  /** 处理建议 */
  suggestion: null | string;
  /** 任务 ID */
  taskId?: string;
  /** 版本 ID */
  versionId?: string;
}

/** tipsConfigJson 解析后的结构 */
export interface TipsConfig {
  amounts?: string[];
  enabled?: boolean;
  note?: string;
}

/** 修改 Skill 的 metadata (PUT /merchant/skills/{skillId} 的 json part) */
export interface MerchantSkillUpdateBody {
  /** 分类 */
  category?: string;
  /** Skill 名称 */
  name?: string;
  /** 市场简介 */
  summary?: string;
  /** 商户编辑后的 Overview 卡片 JSON 字符串 */
  overviewCardsJson?: string;
  /** 建议小费金额 */
  tipAmounts?: string[];
  /** 公开小费说明 */
  tipNote?: string;
  /** 是否开启 Tips */
  tipsEnabled?: boolean;
  /** 版本号; 传文件时指定新版本号, 不传后端自动递增 patch */
  versionNo?: string;
  /** 版本说明 */
  versionNote?: string;
}

/** 上传抽屉打开状态 */
export interface UploadDrawerState {
  /** create 新建上传 / edit 编辑元信息(无文件上传) / reupload 失败后重新上传(文件必填) */
  mode: 'create' | 'edit' | 'reupload';
  /** edit / reupload 时的 Skill ID */
  skillId?: string;
  /** edit 时列表中的当前状态 */
  status?: MarketplaceSkillStatus;
}

/** 详情抽屉打开状态 */
export interface DetailDrawerState {
  /** Skill ID */
  skillId: string;
}

/** 失败详情抽屉打开状态 */
export interface FailureDetailDrawerState extends DetailDrawerState {
  /** Skill 名称 */
  skillName: string;
}

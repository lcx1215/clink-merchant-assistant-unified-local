/**
 * 开户认证整体状态（以服务端为准）
 * - REQUIRED 待提交
 * - REVIEW   审核中（不计入上线指引完成数）
 * - VERIFIED 审核通过
 * - REJECTED 审核拒绝
 */
export type KybStatus = 'REJECTED' | 'REQUIRED' | 'REVIEW' | 'VERIFIED';

/**
 * 个人开户（KYC）认证状态（Sumsub 流程，比 KYB 多 RETRY / ERROR 两态）：
 * - REQUIRED 未开始
 * - REVIEW   审核中
 * - VERIFIED 通过
 * - RETRY    需重试（用户需重新走一次 Sumsub 验证）
 * - REJECTED 最终拒绝
 * - ERROR    异常
 */
export type KycStatus =
  | 'ERROR'
  | 'REJECTED'
  | 'REQUIRED'
  | 'RETRY'
  | 'REVIEW'
  | 'VERIFIED';

/** 上线指引中 product / devSetup 任务状态 */
export type GuideTaskStatus = 'DONE' | 'PENDING';

/**
 * 注册引导状态
 * - NEED_MFA            需要完成 2FA
 * - NEED_MERCHANT_NAME  需要填写商户名称
 * - DONE                已完成注册引导
 */
export type OnboardingStatus = 'DONE' | 'NEED_MERCHANT_NAME' | 'NEED_MFA';

/**
 * 合同类型
 * - MoR     商户记录模式
 * - Billing 账单模式
 */
export type ContractType = 'Billing' | 'MoR';

/**
 * 企业开户文件类型
 * - companyReg   公司注册证明
 * - taxReg       税务登记证明
 * - passport     法人或受益人护照
 * - shareholding 股权结构证明
 */
export type KybFileType = 'companyReg' | 'passport' | 'shareholding' | 'taxReg';

/** 企业开户 KYB 文件（响应） */
export interface KybFileVo {
  fileType: KybFileType | string;
  fileName: string;
  ossId: string;
  sizeText?: string;
  requiredFlag?: 0 | 1;
  extra?: string;
  isDeleted?: number;
}

/** 企业开户 KYB 申请（响应，SelfMerchantKybApplicationVo） */
export interface KybApplicationVo {
  applicationNo?: string;
  userId?: string;
  tenantId?: string;
  tenantName?: string;
  merchantId?: string;
  merchantName?: string;
  /** 开户类型：本期仅 company */
  accountType?: string;
  kybStatus?: KybStatus;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  contractParty?: string;
  contractType?: ContractType | string;
  /** 主体信息：JSON 字符串，保存企业认证表单扩展信息（见 KybSubjectInfo） */
  subjectInfo?: string;
  remarks?: string;
  /** kyc扩展字段，JSON 字符串 */
  extra?: string;
  submittedTime?: string;
  reviewedTime?: string;
  reviewRemark?: string;
  isDeleted?: number;
  files?: KybFileVo[];
}

/**
 * 个人开户 KYC 申请（响应，SelfMerchantKycApplicationVo）。
 * 与 KYB 申请结构不同：身份资料由 Sumsub 采集，此处保存验证状态与 Sumsub 关联信息；
 * 个人开户的业务表单字段（联系人 + individual*）序列化在 extra（JSON 字符串）中，
 * 由 kycVoToDraft 解析回填。
 */
export interface KycApplicationVo {
  userId?: string;
  tenantId?: string;
  merchantId?: string;
  kycStatus?: KycStatus;
  /** Sumsub 身份验证状态（枚举同 KycStatus）；提交 / 草稿接口同源返回 */
  sumsubStatus?: KycStatus;
  /** Sumsub applicantId */
  applicantId?: string;
  /** Sumsub 外部用户 ID */
  externalUserId?: string;
  /** Sumsub levelName（验证流程级别） */
  levelName?: string;
  /** Sumsub 回传：申请人法定姓名（验证通过后展示，明文） */
  sumsubApplicantName?: string;
  /** Sumsub 回传：身份证件类型（如 ID_CARD / PASSPORT，验证通过后展示） */
  sumsubIdDocType?: string;
  /** Sumsub 回传：身份证件号码（验证通过后明文展示，不脱敏） */
  sumsubIdDocNumber?: string;
  /** Sumsub reviewAnswer（GREEN / RED 等） */
  reviewAnswer?: string;
  /** Sumsub reviewRejectType（RETRY / FINAL 等） */
  reviewRejectType?: string;
  /** 拒绝标签摘要 */
  rejectLabels?: string;
  /** 审核备注摘要 */
  reviewRemark?: string;
  /** KYC 草稿扩展字段，JSON 字符串：保存个人开户业务表单字段（见 KycDraftExtra） */
  extra?: string;
  /** 签约主体（顶层返回，与 extra 内同源；个人开户签约配置） */
  contractParty?: string;
  /** 合同类型（顶层返回，与 extra 内同源；个人开户签约配置） */
  contractType?: ContractType | string;
  /** 新手引导是否已完成（提交接口返回） */
  guideCompleted?: boolean;
  submittedTime?: string;
  reviewedTime?: string;
}

/**
 * 个人开户 KYC 业务字段（联系人 + individual* + 签约配置）。
 * 个人开户无 KYB 申请单，签约主体 / 合同类型随这些业务字段一起序列化进 extra。
 */
export interface KycDraftExtra {
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  individualNationality?: string;
  individualResidency?: string;
  individualAddress?: string;
  individualWebsite?: string;
  individualIntro?: string;
  contractParty?: string;
  contractType?: ContractType | string;
  /** 备注（个人经营信息步骤填写，与企业开户 remarks 同源） */
  remarks?: string;
}

/**
 * 个人开户 KYC 草稿保存入参（SelfMerchantKycDraftBo）。
 * 业务字段平铺发送（与接口请求示例一致），同时附带 extra（同字段的 JSON 串）做回填兜底。
 */
export interface KycDraftBo extends KycDraftExtra {
  /** 业务字段的 JSON 串，与平铺字段同源；用于 GET 回填（VO 仅暴露 extra） */
  extra?: string;
}

/**
 * 个人开户 KYC Sumsub WebSDK token（响应，SumsubSdkTokenVo）。
 * 由 POST /kyc/sdk-token 生成，用于前端 `@sumsub/websdk` 拉起验证流程；
 * token 有时效（ttlInSecs），过期需重新请求换新 token。
 */
export interface SumsubSdkTokenVo {
  /** WebSDK access token */
  token?: string;
  /** Sumsub 外部用户 ID */
  externalUserId?: string;
  /** Sumsub levelName（验证流程级别） */
  levelName?: string;
  /** Token 有效期（秒） */
  ttlInSecs?: number;
  /** 当前 KYC 状态（与 /guide kycStatus 同源） */
  kycStatus?: KycStatus;
}

/** 企业开户 KYB 文件（草稿保存入参） */
export interface KybFileBo {
  fileType: KybFileType | string;
  fileName: string;
  ossId: string;
  sizeText?: string;
  requiredFlag?: 0 | 1;
  extra?: string;
}

/** 企业开户 KYB 草稿保存入参（SelfMerchantKybDraftBo） */
export interface KybDraftBo {
  accountType?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  contractParty?: string;
  contractType?: ContractType | string;
  subjectInfo?: string;
  remarks?: string;
  extra?: string;
  files?: KybFileBo[];
}

/** 新手引导进度（响应，SelfMerchantGuideVo） */
export interface GuideVo {
  userId?: string;
  tenantId?: string;
  tenantName?: string;
  merchantId?: string;
  merchantName?: string;
  onboardingStatus?: OnboardingStatus;
  /** 企业开户（KYB）认证状态 */
  kybStatus?: KybStatus;
  /** 个人开户（KYC）认证状态；与 kybStatus 并行，按当前开户分支取用 */
  kycStatus?: KycStatus;
  /**
   * Sumsub 身份验证状态（顶层，专用于个人开户第四步徽标判定）。
   * 枚举与 KycStatus 一致：REQUIRED-未开始；REVIEW-审核中；VERIFIED-通过；
   * RETRY-需重试；REJECTED-最终拒绝；ERROR-异常。
   */
  sumsubStatus?: KycStatus;
  productStatus?: GuideTaskStatus;
  devSetupStatus?: GuideTaskStatus;
  doneCount?: number;
  totalCount?: number;
  /** 是否开放个人开户：true 时开户类型步骤的「个人开户」卡片可选 */
  individualKycEnabled?: boolean;
  /** 是否展示新手引导：后端已判断环境（如 UAT 仅部分商户），仅 true 时展示上线指引面板 */
  showGuide?: boolean;
  /** 是否已显式完成上线指引：用户点击「完成」后置 true，下次登录据此不再展示面板与 Quickstart */
  guideCompleted?: boolean;
  /**
   * 是否展示新手引导 Tour（侧边栏聚光灯导览）：true 表示首次、应自动弹；
   * 用户完成/跳过/关闭后写回 false，下次登录不再自动弹。
   */
  showTours?: boolean;
  /** 是否简易开户商户：true 时 Balance 页按「简易开户」文案展示；缺省 false 按普通商户 */
  productionSimpleOnboarding?: boolean;
  /**
   * 上线指引第二步已选交易模式：ONE_TIME-临时一次性订单；FIXED_PRODUCT-固定商品或订阅。
   * 方向的权威来源，未选择时后端不返回（前端按「未确定」处理，done 态不高亮任何卡）。
   */
  transactionMode?: TransactionMode;
  /** 企业开户申请单（company 分支） */
  kybApplication?: KybApplicationVo | null;
  /** 个人开户申请单（individual 分支，Sumsub 验证记录）；未发起时为 null */
  kycApplication?: KycApplicationVo | null;
}

/** 标记上线指引完成入参（POST /guideComplete） */
export interface GuideCompleteBo {
  /** 固定传 true：表示用户已显式完成上线指引 */
  guideCompleted: boolean;
}

/** 激活上线指引入参（POST /showGuide） */
export interface ShowGuideBo {
  /** 固定传 true：把当前商户 showGuide 置为展示 */
  showGuide: boolean;
}

/** 标记首次引导 Tour 完成入参（POST /toursComplete，SelfMerchantToursCompleteBo） */
export interface ToursCompleteBo {
  /** 固定传 true：表示用户已完成/关闭首次引导 Tour */
  toursCompleted: boolean;
}

/** 标记产品创建完成入参（POST /productComplete，SelfMerchantProductStatusBo） */
export interface ProductStatusBo {
  /** 产品创建状态，当前仅支持 DONE */
  productStatus: 'DONE';
}

/** 上线指引第二步交易模式：ONE_TIME-临时一次性订单；FIXED_PRODUCT-固定商品或订阅 */
export type TransactionMode = 'FIXED_PRODUCT' | 'ONE_TIME';

/** 保存交易模式入参（POST /transactionMode，SelfMerchantTransactionModeBo） */
export interface TransactionModeBo {
  transactionMode: TransactionMode;
}

/** 注册引导状态（响应，SelfMerchantOnboardingVo） */
export interface OnboardingVo {
  userId?: string;
  tenantId?: string;
  merchantId?: string;
  onboardingStatus?: OnboardingStatus;
}

/**
 * 开户类型（前端）
 */
export type KybAccountType = 'company' | 'personal';

/**
 * 个人开户 Sumsub 身份验证状态机（UI 展示用）。
 * 由后端 kycStatus 映射而来（见 kycStatusToSumsub），并在 WebSDK 事件回调中实时更新；
 * 认证结果最终以后端 kycStatus（Sumsub webhook 驱动）为权威。
 */
export type SumsubStatus =
  | 'approved'
  | 'error'
  | 'not_started'
  | 'rejected'
  | 'retry'
  | 'review';

/** 单个上传文件的元信息（向导工作副本） */
export interface KybFileMeta {
  /** 文件名 */
  name: string;
  /** OSS 资源 id */
  ossId?: string;
  /** 人类可读大小，如 "2.4 MB" */
  sizeText?: string;
}

/**
 * 主体信息：序列化到后端 KybApplicationVo.subjectInfo（JSON 字符串）的结构。
 */
export interface KybSubjectInfo {
  // 企业主体（accountType=company）
  entityName?: string;
  entityCode?: string;
  entityTax?: string;
  entityRegion?: string;
  entityWebsite?: string;
  entityAddress?: string;
  entityIntro?: string;

  // 个人主体（accountType=personal）
  individualNationality?: string;
  individualResidency?: string;
  individualAddress?: string;
  individualWebsite?: string;
  individualIntro?: string;
}

/**
 * KYB 草稿（分步表单值的合集，向导工作副本）。
 *
 * 企业主体字段（entity*）保存时打包进 subjectInfo；tenantName / merchantName 为只读回显，
 * 不参与草稿保存（由注册引导阶段设定）。
 */
export interface KybDraft {
  accountType?: KybAccountType;

  // step2 账户基础（tenantName 只读回显）
  tenantName?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;

  // step3 企业主体（保存时 -> subjectInfo）
  entityName?: string;
  entityCode?: string;
  entityTax?: string;
  entityRegion?: string;
  entityWebsite?: string;
  entityAddress?: string;
  entityIntro?: string;

  // step3 个人主体（占位流程，不接后端）
  individualNationality?: string;
  individualResidency?: string;
  individualAddress?: string;
  individualWebsite?: string;
  individualIntro?: string;

  // 商户号（merchantName 只读回显）
  merchantName?: string;

  // 通用
  remarks?: string;

  // step5 企业文件：fileType -> 文件元信息
  files?: Record<string, KybFileMeta>;
}

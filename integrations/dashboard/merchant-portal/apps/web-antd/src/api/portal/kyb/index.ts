import type {
  GuideCompleteBo,
  GuideVo,
  KybAccountType,
  KybApplicationVo,
  KybDraft,
  KybDraftBo,
  KybFileBo,
  KybSubjectInfo,
  KycApplicationVo,
  KycDraftBo,
  KycDraftExtra,
  KycStatus,
  OnboardingVo,
  ProductStatusBo,
  ShowGuideBo,
  SumsubSdkTokenVo,
  SumsubStatus,
  ToursCompleteBo,
  TransactionMode,
  TransactionModeBo,
} from './model';

import { ContentTypeEnum } from '#/api/helper';
import { requestClient } from '#/api/request';

/** 企业开户自助引导接口前缀 */
const BASE = '/platform/merchant/self-onboarding';

/**
 * 签约配置默认值：开户向导已移除「签约配置」步骤，统一默认香港主体 + 全托管（MoR）模式，
 * 提交时写死传给后端，不再由用户在向导内选择。企业 / 个人两个提交 BO 共用。
 */
export const DEFAULT_CONTRACT_PARTY = 'clinkpay_hk';
export const DEFAULT_CONTRACT_TYPE = 'MoR';

/**
 * 选填的企业文件类型（其余均必传），值对应字典 company_files_type。
 * 单一真实源：上传步骤校验与 draftToBo 的 requiredFlag 都基于此，字典改名时同步。
 */
export const OPTIONAL_FILE_TYPES = new Set(['bankAccountStatement']);

/** 文件类型是否必传 */
export function isRequiredFileType(fileType: string) {
  return !OPTIONAL_FILE_TYPES.has(fileType);
}

/**
 * 查询新手引导进度（KYB / 产品创建 / 测试支付三项任务状态）。
 * 仅邀请码注册用户返回数据，否则 null。
 */
export function getOnboardingGuide() {
  // 引导数据缺失属正常态，关闭自动错误提示由调用方兜底
  return requestClient.get<GuideVo | null>(`${BASE}/guide`, {
    errorMessageMode: 'none',
  });
}

/** 标记上线指引已完成（后端持久化 guideCompleted=true，引导面板不再展示）。 */
export function completeOnboardingGuide(data: GuideCompleteBo) {
  return requestClient.post(`${BASE}/guideComplete`, data);
}

/**
 * 激活上线指引（后端把当前商户 showGuide 置 true）。
 * 简易开户商户注册进入时 showGuide=false，用户首次点门禁卡片「去完成开户认证」时调用，
 * 令 home 上线指引面板显现。
 */
export function activateOnboardingGuide() {
  const data: ShowGuideBo = { showGuide: true };
  return requestClient.post(`${BASE}/showGuide`, data);
}

/**
 * 标记上线指引第二步「产品创建」为完成（productStatus=DONE），推进到第三步。
 * 仅「临时一次性订单」方向需显式调用：无真实产品，靠此接口置 DONE；
 * 「固定商品」方向由真实创建产品后后端自动完成第二步，不调此接口。
 */
export function completeOnboardingProduct() {
  const data: ProductStatusBo = { productStatus: 'DONE' };
  return requestClient.post(`${BASE}/productComplete`, data);
}

/**
 * 保存上线指引第二步选定的交易模式（POST /transactionMode，允许覆盖之前的选择）。
 * ONE_TIME-临时一次性订单；FIXED_PRODUCT-固定商品或订阅。方向落库后由 /guide 的
 * transactionMode 回读，作为 done 态方向展示与第三步取参的权威来源。
 */
export function saveTransactionMode(mode: TransactionMode) {
  const data: TransactionModeBo = { transactionMode: mode };
  return requestClient.post(`${BASE}/transactionMode`, data);
}

/**
 * 标记首次引导 Tour 已完成（POST /toursComplete，后端置 showTours=false，下次登录不再自动弹）。
 * 完成/跳过/关闭（×）均视为完成；失败不影响 UX（调用方 try/catch 兜底，会话内已先置 false 防重弹）。
 */
export function completeOnboardingTours() {
  const data: ToursCompleteBo = { toursCompleted: true };
  return requestClient.post(`${BASE}/toursComplete`, data, {
    errorMessageMode: 'none',
  });
}

/** 查询注册引导状态（仅邀请码注册用户返回数据，否则 null）。 */
export function getOnboardingStatus() {
  return requestClient.get<null | OnboardingVo>(BASE);
}

/**
 * 触发 UAT→生产的跨账号同步（顶栏「进入生产环境」首次跳转时调用）。
 * 无请求体，身份取登录态当前租户；后端已防重，返回 true=本次触发、false=之前已触发，
 * 两者都视为成功继续跳转。失败（code!=200）由 requestClient 自动提示并抛错，调用方不跳转。
 */
export function switchToProduction() {
  return requestClient.post<boolean>(`${BASE}/switch-production`);
}

/** 查询企业开户草稿（无草稿时返回带基础租户/商户信息的默认对象）。 */
export function getKybDraft() {
  return requestClient.get<KybApplicationVo>(`${BASE}/kyb/draft`);
}

// 以下保存/提交均用 put/post（非 *WithMsg），成功提示由调用方处理

/** 保存企业开户草稿（已审核通过的 KYB 不允许再修改）。 */
export function saveKybDraft(data: KybDraftBo) {
  return requestClient.put<KybApplicationVo>(`${BASE}/kyb/draft`, data);
}

/** 提交企业开户审核（无请求体；后端读取已存草稿并校验必填文件）。 */
export function submitKyb() {
  return requestClient.post<KybApplicationVo>(`${BASE}/kyb/submit`);
}

/** 查询个人开户草稿（无草稿时返回带基础租户/商户信息的默认对象）。 */
export function getKycDraft() {
  // 纯企业 / 未开通 KYC 的租户该接口可能不可用，关闭自动错误提示由调用方降级兜底
  return requestClient.get<KycApplicationVo>(`${BASE}/kyc/draft`, {
    errorMessageMode: 'none',
  });
}

/** 保存个人开户草稿（审核中/已通过的 KYC 不允许再修改）。 */
export function saveKycDraft(data: KycDraftBo) {
  return requestClient.put<KycApplicationVo>(`${BASE}/kyc/draft`, data);
}

/**
 * 提交个人开户审核（无请求体；后端读取已存草稿）。
 * 未收到 Sumsub webhook 时也允许提交，业务状态进入 REVIEW。
 */
export function submitKyc() {
  return requestClient.post<KycApplicationVo>(`${BASE}/kyc/submit`);
}

/**
 * 生成个人 KYC Sumsub WebSDK token（仅白名单邀请码用户）。
 * 供 `@sumsub/websdk` 拉起验证；token 过期后重复调用换新。
 */
export function getKycSdkToken() {
  return requestClient.post<SumsubSdkTokenVo>(`${BASE}/kyc/sdk-token`);
}

/**
 * UAT 专属：把当前登录商户已有 KYC 申请的 sumsubStatus 直接标记为 VERIFIED，跳过真实 Sumsub 验证。
 * 供个人开户「使用测试数据填充」跳过身份验证；无请求体，form-urlencoded。仅后端配置开启时可用。
 */
export function mockSumsubVerified() {
  return requestClient.post(`${BASE}/sumsub/mock-verified`, undefined, {
    headers: { 'Content-Type': ContentTypeEnum.FORM_URLENCODED },
  });
}

/**
 * 后端 Sumsub 状态（/guide 的 sumsubStatus，枚举同 KycStatus）-> 前端展示状态机。
 * 状态唯一来源是 /guide，UI 仅用于徽标与按钮态展示。
 */
export function kycStatusToSumsub(status?: KycStatus): SumsubStatus {
  switch (status) {
    case 'ERROR': {
      return 'error';
    }
    case 'REJECTED': {
      return 'rejected';
    }
    case 'RETRY': {
      return 'retry';
    }
    case 'REVIEW': {
      return 'review';
    }
    case 'VERIFIED': {
      return 'approved';
    }
    // REQUIRED / undefined 一律视为未开始
    default: {
      return 'not_started';
    }
  }
}

/**
 * 个人开户「有效」认证状态：合并业务状态（kycStatus）与身份验证状态（sumsubStatus）为单一
 * KycStatus，供所有判断点（Home 徽标 / 已提交守卫 / 提交后分流）共用，保证口径一致。
 * 优先级（自上而下，命中即返回）：
 * 1. kyc=REJECTED：业务最终被拒，整体被拒（应重编辑全部资料重提，比单独重做身份验证更彻底）；
 * 2. sumsub ∈ {RETRY, ERROR, REJECTED}：身份验证未通过，需用户处理且会阻断整体通过，必须暴露，
 *    不能被业务态（如 kyc=REVIEW）掩盖——否则用户会卡在只读「审核中」、看不到身份验证已失败；
 * 3. kyc=VERIFIED：业务已过，整体取决于身份验证（此时 sumsub ∈ REQUIRED/REVIEW/VERIFIED），
 *    **两者皆 VERIFIED 才算成功**；
 * 4. 其余（kyc=REVIEW/REQUIRED，sumsub 正常推进中）取业务状态。
 */
export function effectivePersonalKycStatus(
  kyc: KycStatus = 'REQUIRED',
  sumsub: KycStatus = 'REQUIRED',
): KycStatus {
  if (kyc === 'REJECTED') {
    return 'REJECTED';
  }
  if (sumsub === 'RETRY' || sumsub === 'ERROR' || sumsub === 'REJECTED') {
    return sumsub;
  }
  if (kyc === 'VERIFIED') {
    return sumsub;
  }
  return kyc;
}

/* ============================ VO <-> 草稿 映射 ============================ */

/** 安全解析 JSON 字符串，失败时返回 undefined */
function parseJson<T>(raw?: string): T | undefined {
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return undefined;
  }
}

/**
 * 后端申请 VO -> 前端向导草稿。
 * subjectInfo（JSON）按 accountType 还原企业（entity*）或个人（individual*）主体字段；
 * files[] 转为 Record<fileType, 元信息>（个人开户无文件）；tenantName/merchantName 仅只读回显。
 */
export function voToDraft(vo?: KybApplicationVo | null): KybDraft {
  if (!vo) {
    return { accountType: 'company', files: {} };
  }
  // 仅识别 personal，其余（含历史/缺省）按 company 兜底
  const accountType: KybAccountType =
    vo.accountType === 'personal' ? 'personal' : 'company';
  const subject = parseJson<KybSubjectInfo>(vo.subjectInfo) ?? {};
  const files: KybDraft['files'] = {};
  for (const f of vo.files ?? []) {
    if (f.fileType) {
      files[f.fileType] = {
        name: f.fileName,
        ossId: f.ossId,
        sizeText: f.sizeText,
      };
    }
  }
  // 按开户类型只还原对应一组，另一组保持 undefined，避免交叉污染
  const subjectFields: Partial<KybDraft> =
    accountType === 'personal'
      ? {
          individualNationality: subject.individualNationality,
          individualResidency: subject.individualResidency,
          individualAddress: subject.individualAddress,
          // 个人经营网址不在 KYB subjectInfo（draftToBo 个人分支也不打包），其权威源是 KYC extra，
          // 由 kycVoToDraft 回填、调用方覆盖；此处不读 subjectInfo 以免误导。
          individualWebsite: undefined,
          individualIntro: subject.individualIntro,
        }
      : {
          entityName: subject.entityName,
          entityCode: subject.entityCode,
          entityTax: subject.entityTax,
          entityRegion: subject.entityRegion,
          // 企业官网注册阶段写入，存于 subjectInfo.entityWebsite，开户认证内只读回显
          entityWebsite: subject.entityWebsite,
          entityAddress: subject.entityAddress,
          entityIntro: subject.entityIntro,
        };
  return {
    accountType,
    tenantName: vo.tenantName,
    contactName: vo.contactName,
    contactPhone: vo.contactPhone,
    contactEmail: vo.contactEmail,
    ...subjectFields,
    merchantName: vo.merchantName,
    remarks: vo.remarks,
    files,
  };
}

/**
 * 前端向导草稿 -> 后端草稿保存 BO。
 * 按 accountType 将企业（entity*）或个人（individual*）主体字段打包进 subjectInfo；
 * files Record 转数组并补 requiredFlag；不传 tenantName/merchantName（由注册引导阶段设定）。
 */
export function draftToBo(draft: KybDraft): KybDraftBo {
  const accountType: KybAccountType =
    draft.accountType === 'personal' ? 'personal' : 'company';
  // 仅打包当前类型对应的一组，避免把另一类型的残留值带给后端
  const subject: KybSubjectInfo =
    accountType === 'personal'
      ? {
          individualNationality: draft.individualNationality,
          individualResidency: draft.individualResidency,
          individualAddress: draft.individualAddress,
          individualIntro: draft.individualIntro,
        }
      : {
          entityName: draft.entityName,
          entityCode: draft.entityCode,
          entityTax: draft.entityTax,
          entityRegion: draft.entityRegion,
          // 官网只读回显，但须回写 subjectInfo，否则保存草稿会覆盖掉后端已存的网址
          entityWebsite: draft.entityWebsite,
          entityAddress: draft.entityAddress,
          entityIntro: draft.entityIntro,
        };
  const files: KybFileBo[] = Object.entries(draft.files ?? {})
    .filter(([, meta]) => meta?.ossId)
    .map(([fileType, meta]) => ({
      fileType,
      fileName: meta.name,
      ossId: meta.ossId as string,
      sizeText: meta.sizeText,
      // 必传与否按 OPTIONAL_FILE_TYPES 判定，与上传步骤校验保持一致
      requiredFlag: (isRequiredFileType(fileType) ? 1 : 0) as 0 | 1,
    }));
  return {
    accountType,
    contactName: draft.contactName,
    contactPhone: draft.contactPhone,
    contactEmail: draft.contactEmail,
    // 签约配置步骤已移除，统一默认香港主体 + 全托管，写死传参（不再读用户选值）
    contractParty: DEFAULT_CONTRACT_PARTY,
    contractType: DEFAULT_CONTRACT_TYPE,
    subjectInfo: JSON.stringify(subject),
    remarks: draft.remarks,
    files,
  };
}

/* ======================== 个人开户 KYC 草稿映射 ======================== */

/**
 * 个人开户 KYC 申请 VO -> 前端向导草稿（个人业务字段 + 签约配置）。
 * 联系人 + individual* + 签约从 extra（JSON）解析回填，签约字段以顶层 VO 兜底；
 * tenantName/merchantName 等只读回显仍由商户记录提供，此处不返回，调用方按需合并。
 */
export function kycVoToDraft(vo?: KycApplicationVo | null): Partial<KybDraft> {
  const extra = parseJson<KycDraftExtra>(vo?.extra) ?? {};
  return {
    accountType: 'personal',
    contactName: extra.contactName,
    contactPhone: extra.contactPhone,
    contactEmail: extra.contactEmail,
    individualNationality: extra.individualNationality,
    individualResidency: extra.individualResidency,
    individualAddress: extra.individualAddress,
    // 个人经营网址注册阶段写入，存于 extra.individualWebsite，开户认证内只读回显
    individualWebsite: extra.individualWebsite,
    individualIntro: extra.individualIntro,
    remarks: extra.remarks,
  };
}

/**
 * 前端向导草稿 -> 个人开户 KYC 草稿保存 BO。
 * 业务字段平铺发送（与接口请求示例一致），同时附带同字段的 extra（JSON 串）做回填兜底。
 */
export function draftToKycBo(draft: KybDraft): KycDraftBo {
  const extra: KycDraftExtra = {
    contactName: draft.contactName,
    contactPhone: draft.contactPhone,
    contactEmail: draft.contactEmail,
    individualNationality: draft.individualNationality,
    individualResidency: draft.individualResidency,
    individualAddress: draft.individualAddress,
    // 经营网址只读回显，但须回写 extra，否则保存草稿会覆盖掉后端已存的网址
    individualWebsite: draft.individualWebsite,
    individualIntro: draft.individualIntro,
    // 签约配置步骤已移除，统一默认香港主体 + 全托管，写死传参（不再读用户选值）
    contractParty: DEFAULT_CONTRACT_PARTY,
    contractType: DEFAULT_CONTRACT_TYPE,
    remarks: draft.remarks,
  };
  return { ...extra, extra: JSON.stringify(extra) };
}

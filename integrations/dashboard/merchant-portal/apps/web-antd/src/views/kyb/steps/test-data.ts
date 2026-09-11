import type { KybDraft } from '#/api/portal/kyb/model';

// UAT 一键填充示例值。个人分支字段亦定义于 KybDraft，提交时经 draftToKycBo 转 KYC DTO。
// 不含只读回显字段（tenantName/contactEmail/entityWebsite）与 files（需真实 ossId）。

/** 企业开户填充数据 */
export const KYB_TEST_DATA_COMPANY: Partial<KybDraft> = {
  contactName: 'Demo Merchant',
  contactPhone: '+86 13800000000',
  entityName: 'Clink Demo Store Ltd.',
  entityCode: 'DEMO20260629',
  entityTax: 'TAX-DEMO-2026',
  entityRegion: 'SG',
  entityAddress: '1 Demo Road, Singapore',
  entityIntro: 'Sandbox 测试商户，用于验证第一笔支付接入流程。',
};

/** 个人开户填充数据 */
export const KYB_TEST_DATA_INDIVIDUAL: Partial<KybDraft> = {
  contactName: 'Demo Merchant',
  contactPhone: '+86 13800000000',
  individualNationality: 'SG',
  individualResidency: 'SG',
  individualAddress: '1 Demo Road, Singapore',
  individualIntro: 'Sandbox 测试商户，用于验证第一笔支付接入流程。',
};

import { requestClient } from '../request';

export interface CompanyInfo {
  tenantId: string;
  ownerId: any;
  entityName: string;
  registrationNumber: any;
  website: any;
  address: any;
  countryCode: any;
  remark: any;
  domain: string;
  intro: any;
  email: any;
  nickName: string;
  userName: string;
  phonenumber: string;
  taxNumber: string;
  licenseNumber: string;
  extInfo: {
    companyFiles: { [key: string]: { files: string[]; isRequired: boolean } };
  };
}

/**
 * 获取公司信息
 * @returns CompanyInfo
 */
export function getCompanyInfo() {
  return requestClient.get<CompanyInfo>('/platform/tenant/company');
}

/**
 * 个人开户（KYC 通过）主体信息（/platform/tenant/individual 返回）。
 * 该接口自带 kycStatus / sumsubStatus，「基本信息」页个人分支据此展示，无需再读 /guide。
 */
export interface IndividualInfo {
  /** Sumsub 申请人法定姓名（Legal name） */
  sumsubApplicantName: string;
  /** Sumsub 证件类型（ID type，如 ID_CARD / PASSPORT） */
  sumsubIdDocType: string;
  /** KYC 业务状态（开户状态 / 认证状态） */
  kycStatus: string;
  /** Sumsub 身份验证状态（Identity status） */
  sumsubStatus: string;
  /** 国籍 / 地区（国家码） */
  individualNationality: string;
  /** 居住国家 / 地区（国家码） */
  individualResidency: string;
  /** 个人住址 */
  individualAddress: string;
  /** 官方网站 / 店铺链接 */
  individualWebsite: string;
  /** 个人经营说明 */
  individualIntro: string;
  /** 联系人邮箱 */
  contactEmail: string;
  /** 联系人姓名 */
  contactName: string;
  /** 联系电话 */
  contactPhone: string;
}

/**
 * 获取个人开户主体信息（KYC 通过后的展示数据，含状态字段）。
 * @returns IndividualInfo
 */
export function getIndividualInfo() {
  return requestClient.get<IndividualInfo>('/platform/tenant/individual');
}

/**
 * 更新上传的文件
 * @param data 请求参数
 * @param data.companyFiles 文件列表 key -> ossId
 * @returns void
 */
export function companyFileUpdate(data: {
  companyFiles: Record<string, { files: string[] }>;
}) {
  return requestClient.postWithMsg(
    '/platform/tenant/company/updateFileList',
    data,
  );
}

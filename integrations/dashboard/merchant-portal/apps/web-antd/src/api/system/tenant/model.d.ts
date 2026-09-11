import type { MerchantInfo } from '#/api/portal/merchant-auth/model';

export interface Role {
  roleId: string;
  roleName: string;
  roleType?: any;
  roleKey: string;
  menuCheckStrictly?: any;
  status: string;
  remark?: any;
  createTime?: any;
  flag: boolean;
  platformAdmin: boolean;
}

export interface OwnerInfo {
  userId: string;
  tenantId: string;
  tenantName: string;
  userName: string;
  nickName: string;
  userType: string;
  email: string;
  phonenumber: string;
  avatar: string;
  status: string;
  loginIp: string;
  loginDate: string;
  remark?: any;
  createTime: string;
  roles: Role[];
  roleIds?: any;
  otpSecret: string;
  otpUrl: string;
  optSecretStatus: number;
  merchantIds?: any;
}

export interface Role {
  roleId: string;
  roleName: string;
  roleType?: any;
  roleKey: string;
  menuCheckStrictly?: any;
  status: string;
  remark?: any;
  createTime?: any;
  flag: boolean;
  platformAdmin: boolean;
}

export interface ContactInfo {
  userId: string;
  tenantId: string;
  tenantName: string;
  userName: string;
  nickName: string;
  userType: string;
  email: string;
  phonenumber: string;
  avatar: string;
  status: string;
  loginIp: string;
  loginDate: string;
  remark?: any;
  createTime: string;
  roles: Role[];
  roleIds?: any;
  otpSecret: string;
  otpUrl: string;
  optSecretStatus: number;
  merchantIds?: any;
}

export interface MerchantInfo {
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
  tenantId: string;
  merchantId: string;
  merchantName: string;
  logo: string;
  logoUrl: string;
  timezone: string;
  contactId: string;
  contactInfo: ContactInfo;
  countryCode: string;
  status: string;
  remark?: any;
}

export interface Tenant {
  id: string;
  tenantId: string;
  name: string;
  ownerId: string;
  ownerInfo: OwnerInfo;
  licenseNumber?: any;
  address?: any;
  intro?: any;
  domain?: any;
  remark?: any;
  status: string;
  taxRegistrationNumber?: any;
  registrationNumber?: any;
  countryCode?: any;
  email: string;
  website?: any;
  merchantInfo: MerchantInfo[];
  extInfo?: any;
  platformCode: string;
  entity?: Entity;
}

export interface Entity {
  createBy: string;
  createTime: string;
  updateBy?: any;
  updateTime?: any;
  id: number;
  entityId: string;
  tenantId: string;
  platformCode: string;
  entityName: string;
  licenseNumber: string;
  taxNumber: string;
  address: string;
  domain: string;
  intro: string;
  extInfo?: any;
  delFlag: string;
  defaultFlag: number;
  countryCode: string;
  remark: string;
  contractType: string;
}

/**
 * 动态切换租户返回
 */
export interface DynamicTenantResp {
  tenant: {
    name: string;
    tenantId: string;
  };
  merchantList: MerchantInfo[];
  dynamicMerchant: {
    logo: string;
    merchantId: string;
    merchantName: string;
  };
}

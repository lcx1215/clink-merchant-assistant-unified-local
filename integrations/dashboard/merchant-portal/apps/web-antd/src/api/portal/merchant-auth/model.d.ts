export interface MerchantInfo {
  merchantId: string;
  merchantName: string;
  logo: string;
  logoUrl: string;
  timezone: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  /** 官网 / 经营网址：注册阶段设定，开户认证内只读回显的兜底来源 */
  website?: string;
  countryCode: any;
  status: string;
  remark: string;
}

/**
 * 租户 商户 切换返回
 */
export interface TenantAndMerchantSelect {
  tenant: {
    name: string;
    tenantId: string;
  };
  dynamicMerchant: {
    logo: string;
    merchantId: string;
    merchantName: string;
  };
  merchantList: MerchantInfo[];
}

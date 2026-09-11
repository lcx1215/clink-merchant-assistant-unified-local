import { requestClient } from '#/api/request';

/**
 * 系统设置下使用
 * @returns resp
 */
export function getCustomerPortalInfoForMerchant() {
  return requestClient.get<CustomerPortalResponse>(
    '/platform/customer_portal/info',
  );
}

/**
 * 系统设置下使用 保存customer portal信息
 * @param data data
 * @returns void
 */
export function insertCustomerPortalInfoForMerchant(data: any) {
  return requestClient.postWithMsg<void>('/platform/customer_portal/add', data);
}

/**
 * 平台设置下使用
 * @param merchantId 商户ID
 * @returns resp
 */
export function getCustomerPortalInfoForPlatform(merchantId: string) {
  return requestClient.get<CustomerPortalResponse>(
    '/platform/system/customer_portal/info',
    {
      params: { merchantId },
    },
  );
}

export interface CustomerPortalResponse {
  customerPortalConfigId: string;
  customerPortalLink: string;
  customerAccountConfig?: any;
  billingPaymentConfig?: any;
  brandingConfig?: any;
  supportedLanguages?: any;
  localizationComplianceConfig?: any;
  ext?: any;
  businessInformationConfig: {
    businessName: string;
    learnMore: string;
    privacyPolicy: string;
    redirectUrl: string;
    support: string;
    termsOfService: string;
  };
  subscriptionManagementConfig: {
    allowDowngrade?: boolean;
    allowPromotionCodes: boolean;
    allowUpgrade?: boolean;
  };
}

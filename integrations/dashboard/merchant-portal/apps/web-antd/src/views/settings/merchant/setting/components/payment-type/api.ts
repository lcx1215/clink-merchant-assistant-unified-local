import type { PaymentMethodConfigResponse, PaymentTypeStatus } from './api.d';

import { requestClient } from '#/api/request';

/**
 * 更新是否推荐使用Clink支付
 * @returns void
 */
export function recommendWithClink(merchantId?: string) {
  return requestClient.put<void>(
    `/platform/payment_method_config/update/recommendWithClink`,
    undefined,
    {
      params: { merchantId },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    },
  );
}

/**
 * 获取 商户支付方式列表
 * @returns 支付方式列表
 */
export function merchantPaymentMethodList(merchantId?: string) {
  return requestClient.get<PaymentMethodConfigResponse>(
    `/platform/payment_method_config`,
    {
      params: { merchantId },
    },
  );
}

/**
 * 修改是否允许走托管交易标签
 * @param retryWithClink 是否允许走托管交易标签
 * @returns void
 */
export function merchantRetryWithClink(
  retryWithClink: boolean,
  merchantId?: string,
) {
  return requestClient.putWithMsg<void>(
    `/platform/payment_method_config/update/retryWithClink`,
    undefined,
    {
      params: { merchantId, retryWithClink },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    },
  );
}

/**
 * 更新商户支付方式列表
 * @param data 支付方式列表
 * @param data.paymentMethodConfigList 支付方式列表
 * @returns void
 */
export function updateMerchantPaymentMethodList(data: {
  paymentMethodConfigList: PaymentTypeStatus[];
}, merchantId?: string) {
  return requestClient.put<void>(`/platform/payment_method_config`, {
    ...data,
    merchantId,
  });
}

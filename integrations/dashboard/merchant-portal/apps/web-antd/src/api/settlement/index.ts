import type { PageQuery, PageResult } from '../common';
import type { DepositContract, FeeContract } from './model';
import type { SettlementPaymentDetail } from './refund';

import { requestClient } from '../request';

/**
 * 修改商户手续费合同
 * @param data data
 * @returns void
 */
export function updateFeeContract(data: any) {
  return requestClient.putWithMsg<void>('/settlement/feeContract', data);
}

/**
 * 托管标识，0-平台, 1-托管
 */
export const HostedFlag = {
  /**
   * 平台 0
   */
  PLATFORM: 0,
  /**
   * 托管 1
   */
  HOSTED: 1,
};

// 类型推导
export type HostedFlagType = (typeof HostedFlag)[keyof typeof HostedFlag];

/**
 * 查询商户手续费合同list
 * @param merchantId id
 * @param params 其他参数
 * @returns fee list
 */
export function getFeeContractList(merchantId: string, params?: PageQuery) {
  return requestClient.get<PageResult<FeeContract>>(
    '/settlement/feeContract/list',
    {
      params: { merchantId, ...params },
    },
  );
}

/**
 * 查询商户保证金合同
 * @returns fee
 */
export function getDepositContractInfo(merchantId: string) {
  return requestClient.get<DepositContract>('/settlement/depositContract', {
    params: { merchantId },
  });
}

/**
 * 修改商户保证金合同
 * @param data data
 * @returns void
 */
export function updateDepositContractInfo(data: any) {
  return requestClient.putWithMsg<void>('/settlement/depositContract', data);
}

/**
 * 订单详情里使用
 * @param orderId 订单ID
 * @returns data
 */
export function settlementPaymentDetail(orderId: string) {
  return requestClient.get<null | SettlementPaymentDetail>(
    '/settlement/settlement/paymentDetail',
    {
      params: { orderId },
    },
  );
}

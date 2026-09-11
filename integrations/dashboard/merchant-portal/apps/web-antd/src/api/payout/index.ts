import type { PageQuery, PageResult } from '../common';
import type {
  BankListData,
  BankOptions,
  MerchantPayoutInfo,
  PayoutTimeLine,
  TenantBalanceResponse,
} from './model';

import { requestClient } from '../request';

/**
 * 银行账号添加
 *
 * @param data data
 * @returns void
 */
export function bankAccountAdd(data: any) {
  return requestClient.postWithMsg<void>('/payout/settlement/add', data);
}

/**
 * 银行账号修改
 * @param data data
 * @returns void
 */
export function bankAccountUpdate(data: any) {
  return requestClient.postWithMsg<void>('/payout/settlement/edit', data);
}

/**
 * 商户银行卡列表
 * @returns list
 */
export function merchantBankAccountList() {
  return requestClient.get<BankListData[]>('/payout/settlement/list', {});
}

/**
 * 银行账号列表下拉表单查询
 * @param currency 币种
 * @returns options
 */
export function merchantBankAccountOptions(currency: string = 'USD') {
  return requestClient.get<BankOptions[]>(
    `/payout/settlement/dropdown?currency=${currency}`,
  );
}

/**
 * 商户发起提现
 * @param data data
 * @returns void
 */
export function merchantPayout(data: any) {
  return requestClient.postWithMsg<void>('/payout/order/add', data);
}

/**
 * 商户使用的提现列表
 * @param params 查询参数
 * @returns list
 */
export function merchantPayoutList(params?: PageQuery) {
  return requestClient.get('/payout/order/list', { params });
}

/**
 * 管理员(平台设置)使用的提现列表
 * @param params 查询参数
 * @returns list
 */
export function merchantAdminPayoutList(params?: PageQuery) {
  return requestClient.get('/payout/order/admin/list', { params });
}

/**
 * 商户提现详情
 * @param payoutId id
 * @returns info
 */
export function merchantPayoutInfo(payoutId: string) {
  return requestClient.get<PageResult<MerchantPayoutInfo>>(
    `/payout/order/${payoutId}`,
  );
}

/**
 * 只能修改：desc、status、failMessage 三个字段，且，如果status是终态，则不能修改
 * @param data data
 * @returns void
 */
export function merchantAdminPayoutUpdate(data: any) {
  return requestClient.postWithMsg<void>('/payout/order/update', data);
}

/**
 * 卡详情
 * @param id id
 * @returns data
 */
export function bankCardInfo(id: string) {
  return requestClient.get<BankListData>(`/payout/settlement/${id}`);
}

/**
 * 提现详情
 * @param payoutId payoutId
 * @returns data
 */
export function payoutInfo(payoutId: string) {
  return requestClient.get<MerchantPayoutInfo>(`/payout/order/${payoutId}`);
}

/**
 * 可提现金额查询接口
 * @param currency 币种
 * @returns data
 */
export function payoutAmountLimit(currency: string) {
  return requestClient.get<{
    availableBalance: number;
    maximumAmount: number;
    minimumAmount: number;
    payoutAllowed: boolean;
  }>('/payout/order/balance', {
    params: { currency },
  });
}

/**
 * 商户取消提现接口
 * @param data data
 * @param data.payoutId data
 * @param data.failMessage data
 * @returns void
 */
export function merchantCancelPayout(data: {
  failMessage?: string;
  payoutId: string;
}) {
  return requestClient.postWithMsg<void>('/payout/order/cancel', data);
}

/**
 * 提现时间线
 * @param payoutId id
 * @returns data
 */
export function payoutTimeLine(payoutId: string) {
  return requestClient.get<PayoutTimeLine[]>('/payout/order/log', {
    params: { payoutId },
  });
}

/**
 *
 * @returns 获取打款银行
 */
export function getChannelBanks() {
  return requestClient.get<{ code: string }[]>('/payout/order/channelBanks');
}

/**
 * 获取提现手续费
 * @param data 参数
 * @param data.merchantSettlementId 商户结算id
 * @param data.merchantPayoutItems 提现金额
 * @returns void
 */
export function getPayoutFee(data: {
  merchantPayoutItems: {
    merchantId: string;
    payoutAmount: number;
  }[];
  merchantSettlementId: string;
}) {
  return requestClient.post<{ payoutAmount: number; payoutFee: number }>(
    '/payout/order/fee',
    data,
  );
}

/**
 * 获取商户下的可提现余额
 * @param currency 货币
 * @returns void
 */
export function getTenantPayoutBalance(currency: string) {
  return requestClient.get<TenantBalanceResponse>(
    '/payout/order/tenantBalance',
    {
      params: { currency },
    },
  );
}

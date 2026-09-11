import type { BankData, BankOptions } from './model';

import type { PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

export function bankList(params: PageQuery) {
  return requestClient.get<PageResult<BankData>>('/payout/bank/list', {
    params,
  });
}

export function bankAdd(data: any) {
  return requestClient.postWithMsg('/payout/bank/add', data);
}

export function bankUpdate(data: any) {
  return requestClient.postWithMsg('/payout/bank/update', data);
}

export function bankDelete(bankCode: string) {
  return requestClient.get('/payout/bank/delete', {
    params: { bankCode },
    successMessageMode: 'message',
  });
}

/**
 * 1. 添加银行卡页面银行列表信息查询接口
 *
 * @param countryCode 国家码
 * @returns options
 */
export function getBankOptions(countryCode: string) {
  return requestClient.get<BankOptions[]>('/payout/bank/simpleList', {
    params: { countryCode },
  });
}

/**
 * 银行卡审核列表
 * @param params params
 * @returns list
 */
export function reviewBankList(params: PageQuery) {
  return requestClient.get<PageResult<any>>('/payout/settlement/adminList', {
    params,
  });
}

/**
 * 审核银行卡
 * @param data data
 * @returns void
 */
export function reviewBank(data: any) {
  return requestClient.postWithMsg<void>('/payout/settlement/review', data);
}

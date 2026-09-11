import type { OverviewBalance } from './model';

import type { PageQuery } from '#/api/common';

import { requestClient } from '#/api/request';

export function getBalance(params?: { currency: string }) {
  return requestClient.get<OverviewBalance[]>('/platform/balance/getBalance', {
    params,
  });
}

/**
 * 查询商户账单文件记录列表
 * @param params params
 * @returns list
 */
export function billingFileRecord(params?: PageQuery) {
  return requestClient.get('/settlement/billingFileRecord/batch/list', {
    params,
  });
}

/**
 * 新增(生成)商户账单文件记录
 * @param data data
 * @returns void
 */
export function billingFileRecordAdd(data: any) {
  return requestClient.post<void>('/settlement/billingFileRecord', data);
}

/**
 * 查询商户活动
 * @param params params
 * @returns list
 */
export function getActivityList(params?: PageQuery) {
  return requestClient.get('/settlement/activity/list', { params });
}

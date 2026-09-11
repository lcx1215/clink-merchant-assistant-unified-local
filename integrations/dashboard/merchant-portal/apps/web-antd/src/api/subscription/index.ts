import type { AxiosRequestConfig } from '@vben/request';

import type { ID, IDS, PageQuery, PageResult } from '../common';
import type {
  SubscriptionInfo,
  TestClockEvent,
  TestClockInfo,
  TestClockTask,
  UserSubscriptionInfo,
} from './model';

import { requestClient } from '../request';

/**
 * 新增订阅
 * @param data data
 * @returns void
 */
export function subscriptionAdd(data: any) {
  return requestClient.postWithMsg<void>('/subscription', data);
}

/**
 * 修改订阅
 * @param data data
 * @returns void
 */
export function subscriptionUpdate(data: any) {
  return requestClient.putWithMsg<void>('/subscription', data);
}

/**
 * 订阅详情
 * @param subscriptionId id
 * @returns info
 */
export function subscriptionInfo(subscriptionId: ID) {
  return requestClient.get<SubscriptionInfo>(`/subscription/${subscriptionId}`);
}

/**
 * 查询订阅列表
 * @param params params
 * @returns 分页
 */
export function subscriptionList(
  params?: PageQuery,
  config?: AxiosRequestConfig,
) {
  return requestClient.get<PageResult<SubscriptionInfo>>('/subscription/list', {
    ...config,
    params,
  });
}

/**
 * 删除订阅
 * @param subscriptionIds ids
 * @returns void
 */
export function subscriptionDelete(subscriptionIds: IDS) {
  return requestClient.deleteWithMsg(`/subscription/${subscriptionIds}`);
}

/**
 * 取消订阅
 * @param data data
 * @param data.subscriptionId 订阅Id
 * @param data.reason 取消原因
 * @returns void
 */
export function subscriptionCancelSubscription(data: {
  reason: string;
  subscriptionId: ID;
}) {
  return requestClient.postWithMsg<void>(`/subscription/cancel`, data);
}

/**
 * 客户明细订阅列表
 * @param customerId 客户Id
 * @param params 参数
 * @returns 用户订阅信息
 */
export function customerDetailSubscriptionList(
  customerId: string,
  params: PageQuery,
) {
  return requestClient.get<PageResult<UserSubscriptionInfo>>(
    `/subscription/customer/${customerId}`,
    { params },
  );
}

/**
 * 下载pdf
 * @param invoicingId id
 * @returns void
 */
export function downloadInvoicePdf(invoicingId: string) {
  return requestClient.get<Blob>(
    `/subscription/invoice/download/${invoicingId}`,
    {
      isTransformResponse: false,
      responseType: 'blob',
    },
  );
}

export function testClockList() {
  return requestClient.get<TestClockInfo[]>(`/subscription/test-clocks/list`);
}

export function testClockCreate(data: {
  name: string;
  subscriptionId: string;
}) {
  return requestClient.postWithMsg<TestClockInfo>(
    `/subscription/test-clocks`,
    data,
  );
}

export function testClockDetail(clockId: string) {
  return requestClient.get<TestClockInfo>(
    `/subscription/test-clocks/${clockId}`,
  );
}

export function testClockAdvance(
  clockId: string,
  data: { targetFrozenTime: number },
) {
  return requestClient.postWithMsg<TestClockTask>(
    `/subscription/test-clocks/${clockId}/advance`,
    data,
    { timeout: 30_000 },
  );
}

export function testClockComplete(clockId: string, data?: { reason?: string }) {
  return requestClient.postWithMsg<TestClockInfo>(
    `/subscription/test-clocks/${clockId}/complete`,
    data ?? {},
  );
}

export function testClockEvents(clockId: string, taskId?: string) {
  return requestClient.get<TestClockEvent[]>(
    `/subscription/test-clocks/${clockId}/events`,
    {
      params: taskId ? { taskId } : undefined,
    },
  );
}

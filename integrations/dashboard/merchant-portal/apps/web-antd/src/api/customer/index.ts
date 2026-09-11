import type { PageQuery } from '../common';
import type { CustomerInfo } from './model';

import { requestClient } from '../request';

/**
 * 客户信息列表
 * @param params 参数
 * @returns list
 */
export function customerList(params: PageQuery) {
  return requestClient.get('/wallet/customers/list', { params });
}

export function customerInfo(customerId: string) {
  return requestClient.get<CustomerInfo>(`/wallet/customers/${customerId}`);
}

export function customerDelete(customerId: string) {
  return requestClient.postWithMsg(`/wallet/customers/delete/${customerId}`);
}

export function customerUpdate(data: any) {
  return requestClient.postWithMsg(`/wallet/customers/edit`, data);
}

export function customerCreate(data: any) {
  return requestClient.postWithMsg('/wallet/customers', data);
}

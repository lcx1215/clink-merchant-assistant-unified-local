import type { ID, IDS, PageQuery, PageResult } from '../common';
import type {
  CustomerOrderInfo,
  OrderInfo,
  RefundOrderInfo,
  RefundResponse,
} from './model';

import { requestClient } from '../request';

/**
 * 新增订单
 * @param data data
 * @returns void
 */
export function orderAdd(data: any) {
  return requestClient.postWithMsg<void>('/order', data);
}

/**
 * 修改订单
 * @param data data
 * @returns void
 */
export function orderUpdate(data: any) {
  return requestClient.putWithMsg<void>('/order', data);
}

/**
 * 查询订单详情
 * @param orderId orderId
 * @returns info
 */
export function orderInfo(orderId: ID) {
  return requestClient.get<OrderInfo>(`/order/${orderId}`);
}

// 查询订单列表
export function orderList(params?: PageQuery) {
  return requestClient.get<PageResult<OrderInfo>>('/order/list', {
    params,
    timeout: 15_000,
  });
}

// 删除订单
export function orderDelete(orderIds: IDS) {
  return requestClient.deleteWithMsg<void>(`/order/${orderIds}`);
}

/**
 * 退款
 * @param data 退款
 * @returns void
 */
export function refundOrder(data: any) {
  return requestClient.postWithMsg<RefundResponse>('/refund', data);
}

/**
 * 退款详情
 * @param refundOrderId 退款ID
 * @returns info
 */
export function refundOrderInfo(refundOrderId: string) {
  return requestClient.get<RefundOrderInfo>(`/refund/${refundOrderId}`);
}

/**
 * 客户详情查询订单信息
 * @param customerId 客户id
 * @param params 参数
 * @returns list
 */
export function customerDetailOrderList(customerId: string, params: PageQuery) {
  return requestClient.get<PageResult<CustomerOrderInfo>>(
    `/order/customer/${customerId}`,
    { params },
  );
}

/**
 * 获取当前订单id的可退金额
 * @param orderId 订单ID
 * @returns 可退金额
 */
export function getCurrentRefundableAmount(orderId: string) {
  return requestClient.post<number>(`/refund/refundable/${orderId}`);
}

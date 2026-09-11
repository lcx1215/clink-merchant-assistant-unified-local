import type {
  ClawRefundPageParams,
  ClawRefundReviewData,
  ClawRefundVo,
} from './model';

import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 分页查询退款订单列表
 * @param params 请求参数
 * @returns 分页
 */
export function clawRefundList(params?: ClawRefundPageParams) {
  return requestClient.get<PageResult<ClawRefundVo>>('/refund/list', {
    params,
  });
}

/**
 * 退款审核
 * @param data data
 * @returns void
 */
export function clawRefundReview(data: ClawRefundReviewData) {
  return requestClient.postWithMsg<void>('/refund/review', data);
}

import type { PageQuery, PageResult } from '../../common';
import type { RenewRetryPlanBo, RenewRetryPlanVo } from './model';

import { requestClient } from '../../request';

const BASE = '/platform/subscription/renew-retry-plan';

/**
 * 续订重试计划列表（分页）
 */
export function renewRetryPlanList(params: PageQuery & Partial<RenewRetryPlanBo>) {
  return requestClient.get<PageResult<RenewRetryPlanVo>>(`${BASE}/list`, {
    params,
  });
}

/**
 * 新增续订重试计划
 */
export function renewRetryPlanAdd(data: RenewRetryPlanBo, silent = false) {
  return silent
    ? requestClient.post<void>(BASE, data)
    : requestClient.postWithMsg<void>(BASE, data);
}

/**
 * 修改续订重试计划
 */
export function renewRetryPlanUpdate(data: RenewRetryPlanBo, silent = false) {
  return silent
    ? requestClient.put<void>(BASE, data)
    : requestClient.putWithMsg<void>(BASE, data);
}

/**
 * 续订重试计划详情
 */
export function renewRetryPlanInfo(planId: string) {
  return requestClient.get<RenewRetryPlanVo>(`${BASE}/${planId}`);
}

/**
 * 删除续订重试计划
 */
export function renewRetryPlanRemove(planId: string) {
  return requestClient.deleteWithMsg<void>(`${BASE}/${planId}`);
}

/**
 * 启用指定续订重试计划（default / custom 均走此接口，后端按 planId 自行识别）
 */
export function renewRetryPlanEnable(planId: string) {
  return requestClient.putWithMsg<void>(`${BASE}/${planId}/enable`, {});
}

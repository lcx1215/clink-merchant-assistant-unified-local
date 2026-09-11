import type {
  RouteStrategyInfoData,
  RoutingVisualFlowModeInfo,
} from './strategy-type';

import { requestClient } from '#/api/request';

/**
 * 修改路由策略
 * @param data data
 * @returns void
 */
export function routeStrategyUpdate(data: any) {
  return requestClient.putWithMsg('/routing/strategy/edit', data);
}

/**
 * 新增路由策略
 * @param data data
 * @returns void
 */
export function routeStrategyAdd(data: any) {
  return requestClient.postWithMsg('/routing/strategy/add', data);
}

/**
 * 获取路由策略信息
 * @param routingStrategyId 路由策略ID
 * @returns 返回路由策略的查询结果
 */
export function routeStrategyInfo(routingStrategyId: string) {
  return requestClient.get<RouteStrategyInfoData>('/routing/strategy/query', {
    params: { routingStrategyId },
  });
}

/**
 *
 * @returns 获取路由策略列表
 */
export function routeStrategyList() {
  return requestClient.get<RouteStrategyInfoData[]>('/routing/strategy/list');
}

/**
 * 获取当前商户画布路由生效模式
 */
export function routeStrategyVisualFlowMode(merchantId?: string) {
  return requestClient.get<RoutingVisualFlowModeInfo>(
    '/routing/strategy/visual-flow-mode',
    {
      params: { merchantId },
    },
  );
}

/**
 * 删除路由策略
 * @param routingStrategyId 路由策略ID，用于指定要删除的路由策略
 * @returns 返回删除操作的响应结果
 */
export function routeStrategyDelete(routingStrategyId: string) {
  return requestClient.deleteWithMsg('/routing/strategy/remove', {
    params: { routingStrategyId },
  });
}

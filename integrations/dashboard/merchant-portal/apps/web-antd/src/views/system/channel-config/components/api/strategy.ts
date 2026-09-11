import type {
  RouteStrategyInfoData,
  RoutingVisualFlowModeInfo,
} from '#/views/settings/merchant/setting/components/router/api/strategy-type';

import { requestClient } from '#/api/request';

/**
 * 修改路由策略
 * @param data data
 * @returns void
 */
export function routeStrategyUpdateForPlatform(data: any) {
  return requestClient.putWithMsg('/routing/system/strategy/edit', data);
}

/**
 * 新增路由策略
 * @param data data
 * @returns void
 */
export function routeStrategyAddForPlatform(data: any) {
  return requestClient.postWithMsg('/routing/system/strategy/add', data);
}

/**
 * 获取路由策略信息
 * @param routingStrategyId 路由策略ID
 * @returns 返回路由策略的查询结果
 */
export function routeStrategyInfoForPlatform(routingStrategyId: string) {
  return requestClient.get<RouteStrategyInfoData>(
    '/routing/system/strategy/query',
    {
      params: { routingStrategyId },
    },
  );
}

/**
 *
 * @returns 获取路由策略列表
 */
export function routeStrategyListForPlatform() {
  return requestClient.get<RouteStrategyInfoData[]>(
    '/routing/system/strategy/list',
  );
}

/**
 * 获取平台设置下画布路由生效模式
 */
export function routeStrategyVisualFlowModeForPlatform() {
  return requestClient.get<RoutingVisualFlowModeInfo>(
    '/routing/system/strategy/visual-flow-mode',
  );
}

/**
 * 删除路由策略
 * @param routingStrategyId 路由策略ID，用于指定要删除的路由策略
 * @returns 返回删除操作的响应结果
 */
export function routeStrategyDeleteForPlatform(routingStrategyId: string) {
  return requestClient.deleteWithMsg('/routing/system/strategy/remove', {
    params: { routingStrategyId },
  });
}

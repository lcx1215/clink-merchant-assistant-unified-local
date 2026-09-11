import type {
  BasePropertiesAdd,
  BasePropertiesUpdate,
  RoutePropertiesEntity,
} from './model';

import { requestClient } from '#/api/request';

/**
 * 获取路由属性列表
 * @returns void
 */
export function routePropertiesList() {
  return requestClient.get<RoutePropertiesEntity[]>('/routing/properties/list');
}

/**
 * 获取 visual 画布候选路由属性。
 *
 * 该接口会按 smart retry/MoR 边界合并商户属性和平台属性，仅供画布分配/失败重试选择使用。
 */
export function routePropertiesVisualAvailableList(params?: { merchantId?: string }) {
  return requestClient.get<RoutePropertiesEntity[]>(
    '/routing/properties/visual-available-list',
    { params },
  );
}

/**
 * 删除路由属性
 * @param routingPropertiesId id
 * @returns void
 */
export function routePropertiesDelete(routingPropertiesId: string) {
  return requestClient.deleteWithMsg<void>(`/routing/properties/remove`, {
    params: { routingPropertiesId },
  });
}

/**
 * 路由属性更新
 * @param data data
 * @returns void
 */
export function routePropertiesUpdate(data: BasePropertiesUpdate) {
  return requestClient.putWithMsg<void>('/routing/properties/edit', data);
}

/**
 * 路由属性add
 * @param data data
 * @returns void
 */
export function routePropertiesAdd(data: BasePropertiesAdd) {
  return requestClient.postWithMsg<void>('/routing/properties/add', data);
}

/**
 * dsadasd
 * @param routingPropertiesId id
 * @returns void
 */
export function routePropertiesInfo(routingPropertiesId: string) {
  return requestClient.get<any>(`/routing/properties/query`, {
    params: { routingPropertiesId },
  });
}

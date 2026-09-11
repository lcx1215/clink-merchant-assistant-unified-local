import type {
  BasePropertiesAdd,
  BasePropertiesUpdate,
  RoutePropertiesEntity,
} from '#/views/settings/merchant/setting/components/router/api/model';

import { requestClient } from '#/api/request';

/**
 * 获取路由属性列表
 * @returns void
 */
export function routePropertiesListForPlatform() {
  return requestClient.get<RoutePropertiesEntity[]>(
    '/routing/system/properties/list',
  );
}

/**
 * 删除路由属性
 * @param routingPropertiesId id
 * @returns void
 */
export function routePropertiesDeleteForPlatform(routingPropertiesId: string) {
  return requestClient.deleteWithMsg<void>(
    `/routing/system/properties/remove`,
    {
      params: { routingPropertiesId },
    },
  );
}

/**
 * 路由属性更新
 * @param data data
 * @returns void
 */
export function routePropertiesUpdateForPlatform(data: BasePropertiesUpdate) {
  return requestClient.putWithMsg<void>(
    '/routing/system/properties/edit',
    data,
  );
}

/**
 * 路由属性add
 * @param data data
 * @returns void
 */
export function routePropertiesAddForPlatform(data: BasePropertiesAdd) {
  return requestClient.postWithMsg<void>(
    '/routing/system/properties/add',
    data,
  );
}

/**
 * dsadasd
 * @param routingPropertiesId id
 * @returns void
 */
export function routePropertiesInfoForPlatform(routingPropertiesId: string) {
  return requestClient.get<any>(`/routing/system/properties/query`, {
    params: { routingPropertiesId },
  });
}

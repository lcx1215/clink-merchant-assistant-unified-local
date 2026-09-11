import type { PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 当前用户的在线设备
 * @returns Page
 */
export function userOnlineList() {
  return requestClient.get<PageResult<any>>('/platform/online');
}

/**
 * 获取在线用户监控列表
 * @returns Page
 */
export function userOnlineListAll(params?: PageQuery) {
  return requestClient.get<PageResult<any>>('/platform/online/list', {
    params,
  });
}

/**
 * 强退当前在线设备
 * @param tokenId token
 * @returns void
 */
export function userForceLogout(tokenId: string) {
  return requestClient.post<void>(`/platform/online/${tokenId}`);
}

/**
 * 强退
 * @param tokenId token
 * @returns void
 */
export function forceLogout(tokenId: string) {
  return requestClient.deleteWithMsg<void>(`/platform/online/${tokenId}`);
}

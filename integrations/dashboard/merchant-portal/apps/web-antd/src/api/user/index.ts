import type { PageQuery, PageResult } from '../common';
import type { User } from '../system/user/model';

import { requestClient } from '../request';

/**
 * 获取用户列表（提供给系统设置）
 * @param params params
 * @returns void
 */
export function tenantUserList(params?: PageQuery) {
  return requestClient.get<PageResult<User>>('/platform/user/tenant/list', {
    params,
  });
}

/**
 * 获取用户列表（提供给平台设置）
 * @param params params
 * @returns void
 */
export function platformUserList(
  params?: PageQuery,
  options?: { signal?: AbortSignal },
) {
  return requestClient.get<PageResult<User>>('/platform/user/platform/list', {
    params,
    // 请求取消
    signal: options?.signal,
  });
}

/**
 * 系统设置 添加用户
 * @param data data
 * @returns void
 */
export function tenantUserAdd(data: any) {
  return requestClient.postWithMsg<void>('/platform/user', data);
}

import type { StandardKey } from './model';

import type { ID, IDS, PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 新增 API 受限密钥
 * @param data data
 * @returns void
 */
export function apiKeyAdd(data: any) {
  return requestClient.postWithMsg('/platform/apikey', data);
}

/**
 * 修改 API 密钥
 * @param data data
 * @returns void
 */
export function apikeyUpdate(data: any) {
  return requestClient.putWithMsg('/platform/apikey', data);
}

/**
 * 新增 API 标准密钥
 * @returns void
 */
export function standardApikeyAdd() {
  return requestClient.postWithMsg<
    { keyType: 'PK' | 'SK'; keyValue: string }[]
  >(`/platform/apikey/standard`);
}

/**
 * 获取 API 密钥详细信息
 * @param id id
 * @returns any
 */
export function standardApikeyInfo(id: ID) {
  return requestClient.get<StandardKey>(`/platform/apikey/${id}`);
}

/**
 * 查询 API 密钥列表
 * @param params 参数
 * @returns 分页
 */
export function standardApikeyList(params?: PageQuery) {
  return requestClient.get<PageResult<StandardKey>>(`/platform/apikey/list`, {
    params,
  });
}

/**
 * 删除 API 密钥
 * @param ids ids
 * @returns void
 */
export function standardApikeyDelete(ids: IDS) {
  return requestClient.deleteWithMsg<void>(`/platform/apikey/${ids}`);
}

/**
 * 撤销 roll apikey 密钥
 * @param apikeyId apikeyId
 * @param validityPeriod 有效期 枚举
 * @returns void
 */
export function rollApiKey(apikeyId: string, validityPeriod: string) {
  return requestClient.putWithMsg<{ keyType: 'PK' | 'SK'; keyValue: string }>(
    `/platform/apikey/roll/${apikeyId}?validityPeriod=${validityPeriod}`,
  );
}

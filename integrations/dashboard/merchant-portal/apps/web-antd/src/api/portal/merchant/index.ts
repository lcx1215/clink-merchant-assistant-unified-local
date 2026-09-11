import type { SysMerchantVO } from './model';

import type { ID, IDS, PageQuery, PageResult } from '#/api/common';
import type { Entity } from '#/api/system/tenant/model';

import { requestClient } from '#/api/request';

enum Api {
  merchant = '/platform/merchant',
  merchantList = '/platform/merchant/list',
}

// 商户列表
export function merchantList(params?: PageQuery) {
  return requestClient.get<PageResult<SysMerchantVO>>(Api.merchantList, {
    params,
  });
}

// 商户信息
export function merchantInfo(merchantId: ID) {
  return requestClient.get<SysMerchantVO>(`${Api.merchant}/${merchantId}`);
}

// 新增商户：开启加密
export function merchantAdd(data: any) {
  return requestClient.postWithMsg<void>(Api.merchant, data, {
    encrypt: true,
    timeout: 60_000,
  });
}

// 修改商户
export function merchantUpdate(data: any) {
  return requestClient.putWithMsg<void>(Api.merchant, data);
}

// 删除商户
export function merchantRemove(merchantIds: IDS) {
  return requestClient.deleteWithMsg<void>(`${Api.merchant}/${merchantIds}`);
}

/**
 * 激活商户
 * @param merchantId 商户ID
 * @returns void
 */
export function setMerchantEnable(merchantId: string) {
  return requestClient.putWithMsg<void>(
    `/platform/merchant/activate/${merchantId}`,
  );
}

/**
 * 禁用商户
 * @param merchantId 商户ID
 * @returns void
 */
export function setMerchantDisable(merchantId: string) {
  return requestClient.putWithMsg<void>(
    `/platform/merchant/disable/${merchantId}`,
  );
}

/**
 * 获取时区
 * @returns 获取时区
 */
export function merchantTimezone() {
  return requestClient.get<string[]>('/platform/merchant/timezone');
}

/**
 * 给租户管理使用 用户激活审核中商户
 * @param merchantId 商户ID
 * @returns void
 */
export function merchantActive(merchantId: string) {
  return requestClient.putWithMsg(
    `/platform/merchant/activate/admin/${merchantId}`,
  );
}

/**
 * 给租户管理使用 标记为审核失败状态
 * @param merchantId 商户ID
 * @returns void
 */
export function merchantReviewToFail(merchantId: string) {
  return requestClient.putWithMsg(
    `/platform/merchant/audit-fail/admin/${merchantId}`,
  );
}

/**
 * 获取当前租户下所有主体
 * @returns 主体列表
 */
export function subjectOfTenant() {
  return requestClient.get<Entity[]>(`/platform/entity/tenant/list`);
}

/**
 * 修改企业主体信息
 * @param data data
 * @returns void
 */
export function updateMerchantEntity(data: any) {
  return requestClient.putWithMsg<void>('/platform/entity', data);
}

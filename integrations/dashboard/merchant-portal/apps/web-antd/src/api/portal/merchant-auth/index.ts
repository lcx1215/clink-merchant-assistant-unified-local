import type { PageResult } from '../../common';
import type { MerchantInfo, TenantAndMerchantSelect } from './model';

import { requestClient } from '../../request';

/**
 * 查询商户列表
 * @param params
 */
export function merchantListApi(params?: any) {
  return requestClient.get<PageResult<MerchantInfo>>(
    '/platform/merchant/list',
    {
      params,
    },
  );
}

/**
 * 查询用户-商户授权列表
 * @param params 参数
 * @returns any
 */
export function merchantAuthList(params?: any) {
  return requestClient.get<PageResult<MerchantInfo>>(
    '/platform/merchant-auth/list',
    {
      params,
    },
  );
}

/**
 * 动态切换商户
 * @param merchantId 商户编号
 */
export function merchantAuthDynamic(merchantId: string) {
  return requestClient.get<void>(
    `/platform/merchant-auth/dynamic/${merchantId}`,
  );
}

/**
 * 清除动态商户
 */
// export function merchantAuthDynamicClear() {
//   return requestClient.get<void>('/platform/merchant-auth/dynamic/clear');
// }

/**
 * 获取当前选中的租户/商户
 * @returns JsonString 需要转json对象
 */
export function currentTenantAndMerchant() {
  return requestClient.get<TenantAndMerchantSelect>(
    '/platform/merchant-auth/dynamic/current',
  );
}

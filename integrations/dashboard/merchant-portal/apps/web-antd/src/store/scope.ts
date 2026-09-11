import { useUserStore } from '@vben/stores';

import { useMerchantStore } from './merchant';
import { useTenantStore } from './tenant';

/**
 * 解析当前隔离 scope id：商户 > 租户 > 用户 > default。
 *
 * 用于新手引导 / KYB 草稿等「按当前商户隔离」的本地状态，避免多租户 / 多商户
 * 切换时状态互相串号。onboarding store 与 kyb store 共用此逻辑。
 */
export function resolveScopeId(): string {
  try {
    const merchant = useMerchantStore();
    if (merchant.currentMechantId) {
      return `m:${merchant.currentMechantId}`;
    }
  } catch {
    // store 尚未初始化时忽略
  }
  try {
    const tenant = useTenantStore();
    if (tenant.currentTenantId) {
      return `t:${tenant.currentTenantId}`;
    }
  } catch {
    // ignore
  }
  try {
    const user = useUserStore();
    if (user.userInfo?.userId) {
      return `u:${user.userInfo.userId}`;
    }
  } catch {
    // ignore
  }
  return 'default';
}

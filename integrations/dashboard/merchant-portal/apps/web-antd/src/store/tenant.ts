import type { TenantOption } from '#/api/core/auth';

import { ref } from 'vue';

import { defineStore } from 'pinia';

import { tenantList as tenantListApi } from '#/api/core/auth';

/**
 * 用于超级管理员切换租户
 */
export const useTenantStore = defineStore('app-tenant', () => {
  /**
   * 租户列表
   */
  const tenantList = ref<TenantOption[]>([]);
  /**
   * 当前选中的租户id
   */
  const currentTenantId = ref<string | undefined>();
  const lastSelectedTenantId = ref<string | undefined>();

  // const currentTenant = computed(() => {
  //   return tenantList.value.find(
  //     (item) => item.tenantId === currentTenantId.value,
  //   );
  // });

  const currentTenant = ref<TenantOption | undefined>();

  // 初始化 获取租户信息
  async function initTenant() {
    const { voList } = await tenantListApi();
    tenantList.value = voList;
  }

  function $reset() {
    tenantList.value = [];
    currentTenantId.value = undefined;
    lastSelectedTenantId.value = undefined;
    currentTenant.value = undefined;
  }

  return {
    $reset,
    initTenant,
    tenantList,
    currentTenantId,
    lastSelectedTenantId,
    currentTenant,
  };
});

import type { MerchantInfo } from '#/api/portal/merchant-auth/model';

import { computed, ref } from 'vue';

import { defineStore } from 'pinia';

/**
 * 动态切换商户
 */
export const useMerchantStore = defineStore('app-merchant', () => {
  /**
   * 商户列表
   */
  const merchantList = ref<MerchantInfo[]>([]);
  /**
   * 当前选中的商户id
   */
  const currentMechantId = ref<string | undefined>(undefined);
  const lastSelectedMerchantId = ref<string | undefined>(undefined);

  const currentMerchant = computed(() => {
    return merchantList.value.find(
      (item) => item.merchantId === currentMechantId.value,
    );
  });

  /**
   * 用于init/切换租户 set返回的options
   * @param list list
   */
  function setMerchantList(list: MerchantInfo[]) {
    merchantList.value = list;
  }

  function $reset() {
    merchantList.value = [];
    currentMechantId.value = undefined;
    lastSelectedMerchantId.value = undefined;
  }

  return {
    $reset,
    merchantList,
    currentMechantId,
    setMerchantList,
    lastSelectedMerchantId,
    currentMerchant,
  };
});

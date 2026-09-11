<script setup lang="ts">
import type { SelectHandler } from 'ant-design-vue/es/vc-select/Select';

import type { TenantOption } from '#/api';

import { computed, onMounted, ref, unref } from 'vue';
import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { DEFAULT_HOME_PATH } from '@vben/constants';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';

import { message, Select, SkeletonButton, Spin } from 'ant-design-vue';
import { storeToRefs } from 'pinia';

import { tenantDynamicToggle } from '#/api/system/tenant';
import { useDictStore } from '#/store/dict';
import { useGlobalLoadingStore } from '#/store/loading';
import { useMerchantStore } from '#/store/merchant';
import { useTenantStore } from '#/store/tenant';
import { useTenantAndMerchantToggleStore } from '#/store/toggle';

const { hasAccessByRoleType } = useAccess();

const tenantStore = useTenantStore();
const { initTenant } = tenantStore;
const { tenantList, lastSelectedTenantId } = storeToRefs(tenantStore);

const showToggle = computed(() => {
  // 超级管理员
  return hasAccessByRoleType('platform');
});

onMounted(async () => {
  if (!hasAccessByRoleType('platform')) {
    return;
  }
  try {
    loading.value = true;
    // 从接口加载租户options
    await initTenant();
  } finally {
    loading.value = false;
  }
});

const { closeAllTabs, refreshTab } = useTabs();
const router = useRouter();

const dictStore = useDictStore();
const merchantStore = useMerchantStore();

const toggleStore = useTenantAndMerchantToggleStore();

const loading = ref(false);
const loadingStore = useGlobalLoadingStore();
function setLoading(l: boolean) {
  loading.value = l;
  loadingStore.globalLoading = l;
}
/**
 * 选中租户的处理
 * @param tenantId tenantId
 * @param option 当前option
 */
const onSelected: SelectHandler = async (tenantId: string, option: any) => {
  if (unref(lastSelectedTenantId) === tenantId) {
    // createMessage.info('选择一致');
    return;
  }

  try {
    setLoading(true);

    // 设置商户的选中 start
    const { merchantList, dynamicMerchant, tenant } =
      await tenantDynamicToggle(tenantId);
    merchantStore.setMerchantList(merchantList);
    merchantStore.currentMechantId = dynamicMerchant.merchantId;
    merchantStore.lastSelectedMerchantId = dynamicMerchant.merchantId;

    // 这里用于左边的租户名称显示
    tenantStore.currentTenant = tenant;
    // 设置商户的选中 end

    lastSelectedTenantId.value = tenantId;
    message.success(`${$t('component.tenantToggle.switch')} ${option.name}`);

    // 标签页通信 已经切换
    toggleStore.sendTenantOrMerchantChangeMessage();

    // 需要关闭全部标签页
    closeAllTabs();
    /**
     * 必须优先重置字典缓存 否则首页用到字典的情况会产生竞态
     */
    dictStore.resetCache();
    // 切换完加载首页
    await router.push(DEFAULT_HOME_PATH);
    await refreshTab();
  } catch (error) {
    console.error(error);
  } finally {
    setLoading(false);
  }
};

/**
 * select搜索使用
 * @param input 输入内容
 * @param option 选项
 */
function filterOption(input: string, option: TenantOption) {
  return option.name.toLowerCase().includes(input.toLowerCase());
}
</script>

<template>
  <div v-if="showToggle" class="mr-[16px] hidden md:flex">
    <Select
      v-if="tenantList.length > 0"
      v-model:value="tenantStore.currentTenantId"
      :field-names="{ label: 'name', value: 'tenantId' }"
      :filter-option="filterOption"
      :options="tenantList"
      :disabled="loading"
      class="w-60"
      show-search
      :dropdown-style="{ zIndex: 1000, position: 'fixed', borderRadius: '6px' }"
      @select="onSelected"
    >
      <template v-if="loading" #suffixIcon>
        <Spin size="small" spinning />
      </template>
    </Select>
    <SkeletonButton v-else :active="true" />
  </div>
</template>

<style lang="scss" scoped>
// 当选中时 添加border样式
</style>

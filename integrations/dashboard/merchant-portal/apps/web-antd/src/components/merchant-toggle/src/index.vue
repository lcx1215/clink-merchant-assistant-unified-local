<script setup lang="ts">
import type { SelectHandler } from 'ant-design-vue/es/vc-select/Select';

import { nextTick, ref, unref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { DEFAULT_HOME_PATH } from '@vben/constants';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import {
  Avatar,
  message,
  Select,
  SelectOption,
  SkeletonButton,
} from 'ant-design-vue';
import { storeToRefs } from 'pinia';

import { merchantAuthDynamic } from '#/api/portal/merchant-auth';
import defaultStorePng from '#/assets/store.png';
import { useGlobalLoadingStore } from '#/store/loading';
import { useMerchantStore } from '#/store/merchant';
import { useTenantAndMerchantToggleStore } from '#/store/toggle';

defineProps<{
  selectClass?: string;
}>();

const merchantStore = useMerchantStore();
const { merchantList, lastSelectedMerchantId } = storeToRefs(merchantStore);

const { refreshTab, closeOtherTabs, closeAllTabs } = useTabs();
const router = useRouter();
const route = useRoute();

const toggleStore = useTenantAndMerchantToggleStore();
const loadingStore = useGlobalLoadingStore();
/**
 * 选中租户的处理
 * @param merchantId tenantId
 */
const onSelected: SelectHandler = async (merchantId: string) => {
  if (unref(lastSelectedMerchantId) === merchantId) {
    // 选择一致 不处理
    return;
  }
  try {
    loadingStore.globalLoading = true;

    await merchantAuthDynamic(merchantId);
    lastSelectedMerchantId.value = merchantId;

    const merchantName =
      merchantList.value.find((item) => item.merchantId === merchantId)
        ?.merchantName ?? 'Merchant Name';
    message.success(`${$t('component.merchantToggle.switch')} ${merchantName}`);

    // 标签页通信 已经切换
    toggleStore.sendTenantOrMerchantChangeMessage();

    // 控制页面刷新的逻辑
    if (route.meta.isRedirectPage) {
      await closeAllTabs();
      /**
       * 需要跳转的页面 比如详情页
       * 回到首页
       */
      router.push(DEFAULT_HOME_PATH);
    } else {
      await closeOtherTabs();
      /**
       * 非详情页 直接刷新当前页
       */
      refreshTab();
    }
  } catch (error) {
    console.error(error);
  } finally {
    loadingStore.globalLoading = false;
  }
};

const open = ref(false);
/**
 * 模拟切换 展开options缓存私有桶图片 防止过期后展开options会过期
 */
watch(
  () => merchantStore.merchantList,
  async (v) => {
    if (v.length > 0) {
      open.value = true;
      await nextTick();
      open.value = false;
    }
  },
);

// 点击时toggle open的状态
function onSelectClick() {
  open.value = !open.value;
}
</script>

<template>
  <div class="merchant-toggle hidden md:block">
    <!-- 手动控制open/hidden 监听click/blur事件 -->
    <Select
      v-if="merchantList.length > 0"
      v-model:value="merchantStore.currentMechantId"
      :class="selectClass"
      :dropdown-match-select-width="false"
      :get-popup-container="getPopupContainer"
      :dropdown-style="{ zIndex: 1000 }"
      :loading="loadingStore.globalLoading"
      @select="onSelected"
      :open="open"
      @blur.stop="open = false"
      @click.stop="onSelectClick"
    >
      <SelectOption
        v-for="item in merchantList"
        :key="item.merchantId"
        :value="item.merchantId"
      >
        <div class="flex items-center gap-2">
          <Avatar
            class="bg-white"
            :size="18"
            :src="item.logoUrl || defaultStorePng"
          />
          <span class="flex-1 overflow-hidden text-ellipsis">
            {{ item.merchantName }}
          </span>
        </div>
      </SelectOption>
    </Select>
    <div v-else class="w-[120px]">
      <SkeletonButton :style="{ width: '100%' }" :active="true" size="small" />
    </div>
  </div>
</template>

<style lang="scss">
.merchant-toggle {
  .ant-select-selector {
    padding: 0 4px !important;
    color: white;
    background-color: transparent !important;
    border: none !important;
    box-shadow: none !important;
  }

  .ant-select-dropdown {
    border-radius: 6px !important;
  }

  .ant-select-arrow {
    color: white;
  }

  .ant-select-single.ant-select-open .ant-select-selection-item {
    color: white;
  }
}
</style>

<style>
.merchant-toggle .ant-skeleton-button {
  background: rgb(255 255 255 / 20%);
}

.merchant-toggle .ant-skeleton.ant-skeleton-element .ant-skeleton-button-sm {
  display: block;
  width: 100%;
}

.merchant-toggle .ant-skeleton-active .ant-skeleton-button::after {
  background: linear-gradient(
    90deg,
    transparent,
    rgb(255 255 255 / 36%),
    transparent
  );
}
</style>

<style lang="scss">
/**
处理滚动条颜色异常
*/
.merchant-toggle div.rc-virtual-list-holder {
  scrollbar-color: rgb(0 0 0 / 25%) white;
  scrollbar-width: thin;

  &::-webkit-scrollbar {
    @apply w-[10px];

    background: white !important;
  }

  &::-webkit-scrollbar-track {
    background: white !important;
  }

  &::-webkit-scrollbar-thumb {
    background: rgb(0 0 0 / 25%) !important;
    border: none;
    border-radius: 2px;
  }
}
</style>

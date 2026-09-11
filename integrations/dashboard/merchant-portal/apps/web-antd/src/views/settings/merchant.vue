<script setup lang="ts">
import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { useTabs } from '@vben/hooks';
import { cn } from '@vben/utils';

import { Spin } from 'ant-design-vue';

import { useMerchantStore } from '#/store/merchant';

const router = useRouter();
const route = useRoute();
const merchantStore = useMerchantStore();
// const { hasAccessByCodes } = useAccess();

const { closeCurrentTab } = useTabs();
async function toPage(merchantId?: string) {
  if (!merchantId) {
    return;
  }
  closeCurrentTab();
  await router.push({
    path: `/settings/merchant/${merchantId}`,
    query: route.query,
  });
}
/**
 * 由于currentMechantId 是在 调用接口后 才会赋值 所以需要在赋值后 立即跳转
 * 应用于直接使用/settings/merchant F5 刷新页面的情况
 */
const stopWatch = watch(() => merchantStore.currentMechantId, toPage);

/**
 * 不为空的情况下 直接跳转 并且停止监听
 */
if (merchantStore.currentMechantId) {
  stopWatch();
  toPage(merchantStore.currentMechantId);
}
</script>

<template>
  <Page auto-content-height>
    <div :class="cn('flex items-center justify-center', 'size-full')">
      <Spin size="large" />
    </div>
  </Page>
</template>

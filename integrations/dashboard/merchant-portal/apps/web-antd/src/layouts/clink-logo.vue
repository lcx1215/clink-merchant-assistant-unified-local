<script setup lang="ts">
import { computed } from 'vue';

import { usePreferences } from '@vben/preferences';
import { cn } from '@vben/utils';

import { Avatar, SkeletonButton } from 'ant-design-vue';

import defaultStorePng from '#/assets/store.png';
import { MerchantToggle } from '#/components/merchant-toggle';
import { useMerchantStore } from '#/store/merchant';
import { useTenantStore } from '#/store/tenant';

defineOptions({ name: 'ClinkLogo', inheritAttrs: false });

/**
 * 侧边栏是否折叠
 */
const { sidebarCollapsed } = usePreferences();

const tenantStore = useTenantStore();

const tenantName = computed(() => {
  return tenantStore.currentTenant?.name;
});

const merchantStore = useMerchantStore();
</script>

<template>
  <div
    v-if="!sidebarCollapsed"
    class="flex h-full flex-col justify-center gap-2 border-b px-3 text-white"
  >
    <span
      v-if="tenantName"
      class="overflow-hidden text-ellipsis text-nowrap px-1 text-xl font-semibold"
    >
      {{ tenantName }}
    </span>
    <SkeletonButton
      v-else
      :active="true"
      :class="cn('clink-logo-skeleton')"
      size="small"
    />
    <MerchantToggle select-class="w-full" />
  </div>
  <div class="flex h-full items-center justify-center" v-else>
    <Avatar
      class="bg-white"
      :src="merchantStore.currentMerchant?.logoUrl || defaultStorePng"
      :size="30"
    />
  </div>
</template>

<style scoped>
:deep(.clink-logo-skeleton .ant-skeleton-button) {
  background: rgb(255 255 255 / 20%);
}

:deep(.clink-logo-skeleton.ant-skeleton-active .ant-skeleton-button::after) {
  background: linear-gradient(
    90deg,
    transparent,
    rgb(255 255 255 / 36%),
    transparent
  );
}
</style>

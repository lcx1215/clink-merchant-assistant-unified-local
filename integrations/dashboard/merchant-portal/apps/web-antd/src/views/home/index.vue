<script setup lang="ts">
import { onActivated, onMounted } from 'vue';

import { useOnboardingStore } from '#/store/onboarding';

import GettingStarted from './components/getting-started/index.vue';
import MerchantTour from './components/tour/index.vue';
import { useTour } from './components/tour/use-tour';
import { useMerchantCurrencySymbol } from './data';
import Overview from './overview/overview.vue';
import Today from './today/today.vue';

// 两块内容都要用到 变量提升 在mount获取
const { loadMerchantSymbol } = useMerchantCurrencySymbol();
const onboarding = useOnboardingStore();
const tour = useTour();
let initialActivation = true;

onMounted(async () => {
  loadMerchantSymbol();
  // 引导状态以 /guide 为准；首次（showGuide && showTours）自动弹侧边栏导览
  await onboarding.refreshGuide();
  if (onboarding.shouldShowTours) {
    tour.start();
  }
});

// Home 受 KeepAlive 缓存：从 Products 返回时组件不会重新 mounted，需强制回读
// /guide，才能拿到产品创建后的 productStatus 和待补选的 transactionMode。
onActivated(() => {
  if (initialActivation) {
    initialActivation = false;
    return;
  }
  onboarding.refreshGuide({ force: true });
});
</script>

<template>
  <div class="p-6">
    <GettingStarted />
    <Today />
    <Overview />
    <MerchantTour />
  </div>
</template>

<script lang="ts" setup>
import { computed, onMounted } from 'vue';

import { VbenLoading } from '@vben/common-ui';
import { useAntdDesignTokens, useWatermark } from '@vben/hooks';
import { preferences, usePreferences } from '@vben/preferences';
import { cn } from '@vben/utils';

import { App, ConfigProvider, theme } from 'ant-design-vue';

import { antdLocale } from '#/locales';
import { useMultipleLoginsStore } from '#/store/multiple-logins';

import { useGlobalLoadingStore } from './store/loading';
import { storageEnableStaging } from './utils/staging';

defineOptions({ name: 'App' });

const { isDark } = usePreferences();
const { tokens } = useAntdDesignTokens();

const tokenTheme = computed(() => {
  const algorithm = isDark.value
    ? [theme.darkAlgorithm]
    : [theme.defaultAlgorithm];

  // antd 紧凑模式算法
  if (preferences.app.compact) {
    algorithm.push(theme.compactAlgorithm);
  }

  return {
    algorithm,
    token: tokens,
  };
});

const { startListeningMessage } = useMultipleLoginsStore();
onMounted(startListeningMessage);

//  staging 环境下添加水印
const { updateWatermark } = useWatermark();
if (storageEnableStaging()) {
  updateWatermark({
    content: 'Staging',
  });
}

const loadingStore = useGlobalLoadingStore();
</script>

<template>
  <ConfigProvider :locale="antdLocale" :theme="tokenTheme">
    <App>
      <RouterView />
    </App>
    <!-- 全局 全屏遮罩 -->
    <Teleport to="body">
      <div
        :class="cn('fixed', { 'inset-0 z-[2000]': loadingStore.globalLoading })"
      >
        <VbenLoading
          :spinning="loadingStore.globalLoading"
          :min-loading-time="300"
        />
      </div>
    </Teleport>
  </ConfigProvider>
</template>

<style lang="scss">
body {
  /**
   * 全局启用 抗锯齿字体
   * @see https://developer.mozilla.org/zh-CN/docs/Web/CSS/font-smooth
   */
  @apply antialiased;
}
</style>

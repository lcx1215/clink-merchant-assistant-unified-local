<!--
altcha的npm包只能在web-antd中使用  在别的包会导致打包丢失
-->
<script setup lang="ts">
import type { CSSProperties } from 'vue';

import { computed, ref } from 'vue';

import { usePreferences } from '@vben/preferences';

import 'altcha';
import 'altcha/i18n/zh-cn';
import 'altcha/i18n/en';

interface Props {
  style?: CSSProperties;
}

defineProps<Props>();

type AltchaWidgetInstance = AltchaWidget | AltchaWidgetMethods | HTMLElement;

const altchaWidgetRef = ref<AltchaWidgetInstance | null>(null);

const { locale } = usePreferences();

/**
 * 需要转换locale
 */
const localeToAltchaLocale = {
  'zh-CN': 'zh-cn',
  'en-US': 'en',
};
const currentLocaleWithFormat = computed(() => {
  return localeToAltchaLocale[locale.value];
});

defineExpose(
  new Proxy(
    {},
    {
      get(_target, prop) {
        return altchaWidgetRef.value?.[prop as keyof AltchaWidgetInstance];
      },
      has(_target, prop) {
        if (!altchaWidgetRef.value) {
          return false;
        }
        return prop in altchaWidgetRef.value;
      },
    },
  ),
);
</script>

<template>
  <altcha-widget
    v-bind="$attrs"
    ref="altchaWidgetRef"
    :refetchonexpire="false"
    :style="style"
    :language="currentLocaleWithFormat"
  />
</template>

<style lang="scss">
/**
图标和后面文字居中
*/
div.altcha-error {
  display: flex;
  align-items: center;
}
</style>

<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationRegister, z } from '@vben/common-ui';
import { DEFAULT_HOME_PATH } from '@vben/constants';
import { $t } from '@vben/locales';

import { completeSelfMerchantNameApi } from '#/api';
import { useAuthStore } from '#/store';
import { urlRule } from '#/views/kyb/data';

const router = useRouter();
const authStore = useAuthStore();
const loading = ref(false);

const formSchema = computed((): VbenFormSchema[] => [
  {
    component: 'VbenInput',
    componentProps: {
      placeholder: $t('authentication.selfMerchantName'),
    },
    description: $t('authentication.selfMerchantNameHint'),
    fieldName: 'merchantName',
    label: $t('authentication.selfMerchantName'),
    rules: z
      .string()
      .min(1, { message: $t('authentication.selfMerchantNameRequired') })
      .max(30, { message: $t('authentication.selfMerchantNameMaxLength') }),
    // 让控件与提示文案纵向排列：提示词显示在输入框下方而非右侧；
    // [&_p]:ml-0 清掉 FormDescription 写死的 ml-1，使提示文字与输入框左缘对齐
    wrapperClass: 'flex-col items-stretch [&_p]:ml-0',
  },
  {
    component: 'VbenInput',
    componentProps: {
      placeholder: $t('authentication.selfMerchantWebsitePlaceholder'),
    },
    description: $t('authentication.selfMerchantWebsiteHint'),
    fieldName: 'website',
    label: $t('authentication.selfMerchantWebsite'),
    rules: urlRule($t('authentication.selfMerchantWebsite')),
    // 让控件与提示文案纵向排列：提示词显示在输入框下方而非右侧；
    // [&_p]:ml-0 清掉 FormDescription 写死的 ml-1，使提示文字与输入框左缘对齐
    wrapperClass: 'flex-col items-stretch [&_p]:ml-0',
  },
]);

async function handleSubmit(value: Recordable<any>) {
  try {
    loading.value = true;
    await completeSelfMerchantNameApi(
      value.merchantName?.trim(),
      value.website?.trim(),
    );
    authStore.setSelfMerchantOnboardingChecked(true);
    await authStore.fetchUserInfo();
    await router.push(DEFAULT_HOME_PATH);
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <AuthenticationRegister
    :form-schema="formSchema"
    :loading="loading"
    :sub-title="$t('authentication.selfMerchantCompleteRegistrationSubtitle')"
    :submit-button-text="$t('authentication.confirm')"
    :title="$t('authentication.selfMerchantCompleteRegistration')"
    @submit="handleSubmit"
  />
</template>

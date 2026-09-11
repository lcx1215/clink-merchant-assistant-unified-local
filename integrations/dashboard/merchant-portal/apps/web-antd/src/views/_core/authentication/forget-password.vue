<script lang="ts" setup>
import type { VbenFormSchema } from '@vben/common-ui';
import type { Recordable } from '@vben/types';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { AuthenticationForgetPassword, z } from '@vben/common-ui';
import { LOGIN_PATH } from '@vben/constants';
import { $t } from '@vben/locales';

import { Modal } from 'ant-design-vue';

import { sendResetPasswordEmail } from '#/api';

defineOptions({ name: 'ForgetPassword' });

const loading = ref(false);

const formSchema = computed((): VbenFormSchema[] => {
  return [
    {
      component: 'VbenInput',
      componentProps: {
        placeholder: 'example@example.com',
      },
      fieldName: 'email',
      label: $t('authentication.email'),
      rules: z
        .string()
        .min(1, { message: $t('authentication.emailTip') })
        .email($t('authentication.emailValidErrorTip')),
    },
  ];
});

const router = useRouter();
async function handleSubmit(value: Recordable<any>) {
  console.log('reset email:', value);
  try {
    await sendResetPasswordEmail(value.email);
    Modal.info({
      title: $t('pages.common.tip'),
      content: $t('pages.authentication.sendResetLinkSuccess'),
      centered: true,
      onOk: () => {
        router.push(LOGIN_PATH);
      },
    });
  } catch (error) {
    console.error(error);
  }
}
</script>

<template>
  <AuthenticationForgetPassword
    :form-schema="formSchema"
    :loading="loading"
    @submit="handleSubmit"
  />
</template>

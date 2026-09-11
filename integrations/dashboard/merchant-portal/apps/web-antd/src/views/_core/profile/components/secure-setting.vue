<script setup lang="ts">
import type { UpdatePasswordParam } from '#/api/system/profile/model';

import { PASSWORD_VALIDATE_REG } from '@vben/constants';
import { $t } from '@vben/locales';

import { Divider, Modal } from 'ant-design-vue';
import { omit } from 'lodash-es';

import { useVbenForm, z } from '#/adapter/form';
import { userUpdatePassword } from '#/api/system/profile';
import { useAuthStore } from '#/store';

import MfaSetting from './mfa-setting.vue';

const minLength = 12;
const maxLength = 16;

const [BasicForm, formApi] = useVbenForm({
  actionWrapperClass: 'm-l-auto col-span-[-2/-1] flex justify-end items-end',
  wrapperClass:
    'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4',
  commonConfig: {
    labelWidth: 90,
  },
  layout: 'vertical',
  handleSubmit,
  resetButtonOptions: {
    show: false,
  },
  schema: [
    {
      component: 'InputPassword',
      fieldName: 'oldPassword',
      label: $t('profile.oldPassword'),
      rules: z
        .string({
          message: $t('profile.inputRequired', [$t('profile.oldPassword')]),
        })
        // 兼容之前的密码 最小长度需要放开
        .min(1, $t('profile.inputRequired', [$t('profile.oldPassword')]))
        .max(maxLength, $t('profile.maxLength', [maxLength])),
    },
    {
      component: 'InputPassword',
      dependencies: {
        rules(values) {
          return z
            .string({
              message: $t('profile.inputRequired', [$t('profile.newPassword')]),
            })
            .min(minLength, $t('profile.minLength', [minLength]))
            .max(maxLength, $t('profile.maxLength', [maxLength]))
            .regex(PASSWORD_VALIDATE_REG, $t('profile.passwordValidate'))
            .refine(
              (value) => value !== values.oldPassword,
              $t('profile.oldAndNewPassword'),
            );
        },
        triggerFields: ['newPassword', 'oldPassword'],
      },
      fieldName: 'newPassword',
      label: $t('profile.newPassword'),
      rules: 'required',
    },
    {
      component: 'InputPassword',
      dependencies: {
        rules(values) {
          return z
            .string({
              message: $t('profile.inputRequired', [
                $t('profile.confirmPassword'),
              ]),
            })
            .min(minLength, $t('profile.minLength', [minLength]))
            .max(maxLength, $t('profile.maxLength', [maxLength]))
            .regex(PASSWORD_VALIDATE_REG, $t('profile.passwordValidate'))
            .refine(
              (value) => value === values.newPassword,
              $t('profile.notMatch'),
            );
        },
        triggerFields: ['newPassword', 'confirmPassword'],
      },
      fieldName: 'confirmPassword',
      label: $t('profile.confirmPassword'),
      rules: 'required',
    },
  ],
  submitButtonOptions: {
    content: $t('profile.updatePassword'),
  },
});

function buttonLoading(loading: boolean) {
  formApi.setState((prev) => ({
    ...prev,
    submitButtonOptions: { ...prev.submitButtonOptions, loading },
  }));
}

const authStore = useAuthStore();
function handleSubmit(values: any) {
  Modal.confirm({
    content: $t('profile.confirmUpdatePassword'),
    onOk: async () => {
      try {
        buttonLoading(true);
        const data = omit(values, ['confirmPassword']) as UpdatePasswordParam;
        await userUpdatePassword(data);
        await authStore.logout(true);
      } catch (error) {
        console.error(error);
      } finally {
        buttonLoading(false);
      }
    },
    title: $t('pages.common.tip'),
  });
}
</script>

<template>
  <div class="mt-[16px] flex w-full flex-col">
    <BasicForm class="profile-reset-pwd-form" />
    <Divider />
    <MfaSetting />
  </div>
</template>

<style lang="scss">
// old password校验位置不正确
.profile-reset-pwd-form {
  p[role='alert'].bottom-1 {
    bottom: unset;
  }
}
</style>

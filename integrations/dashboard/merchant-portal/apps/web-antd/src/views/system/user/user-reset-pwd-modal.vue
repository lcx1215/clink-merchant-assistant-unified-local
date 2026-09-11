<script setup lang="ts">
import type { ResetPwdParam, User } from '#/api/system/user/model';

import { ref } from 'vue';

import { useVbenModal, z } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { useVbenForm } from '#/adapter/form';
import { userResetPassword } from '#/api/system/user';

const emit = defineEmits<{ reload: [] }>();

const [BasicModal, modalApi] = useVbenModal({
  onClosed: handleClosed,
  onConfirm: handleSubmit,
  onOpenChange: handleOpenChange,
});

const [BasicForm, formApi] = useVbenForm({
  schema: [
    {
      component: 'Input',
      dependencies: {
        show: () => false,
        triggerFields: [''],
      },
      fieldName: 'userId',
      label: '用户ID',
      rules: 'required',
    },
    {
      component: 'InputPassword',
      componentProps: {
        placeholder: $t('profile.minLength'),
      },
      fieldName: 'password',
      label: $t('profile.newPassword'),
      rules: z
        .string()
        .min(5, { message: $t('profile.minLength') })
        .max(20, { message: $t('profile.maxLength') }),
    },
  ],
  showDefaultActions: false,
  layout: 'vertical',
  commonConfig: {
    labelWidth: 130,
  },
});

const userInfo = ref<User>();
async function handleOpenChange(open: boolean) {
  if (!open) {
    return null;
  }
  modalApi.modalLoading(true);

  const { record } = modalApi.getData() as { record: User };
  userInfo.value = record;
  await formApi.setValues({ userId: record.userId });

  modalApi.modalLoading(false);
}

async function handleSubmit() {
  try {
    modalApi.modalLoading(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = await formApi.getValues();
    await userResetPassword(data as ResetPwdParam);
    emit('reload');
    handleClosed();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.modalLoading(false);
  }
}

async function handleClosed() {
  modalApi.close();
  await formApi.resetForm();
  userInfo.value = undefined;
}
</script>

<template>
  <BasicModal
    :close-on-click-modal="false"
    :fullscreen-button="false"
    :title="$t('platform.user.resetPwd')"
  >
    <div class="flex flex-col gap-[12px]">
      <div class="ml-2">
        {{ $t('platform.user.resetUserPwd', [userInfo?.email]) }}
      </div>
      <BasicForm />
    </div>
  </BasicModal>
</template>

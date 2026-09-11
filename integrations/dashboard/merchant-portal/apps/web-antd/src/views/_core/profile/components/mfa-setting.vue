<script setup lang="ts">
import type { Recordable } from '@vben/types';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import { useQRCode } from '@vueuse/integrations/useQRCode';
import { Button, Modal, Skeleton, Tag } from 'ant-design-vue';

import { useVbenForm, z } from '#/adapter/form';
import { preResetOtp, resetOtp, userProfile } from '#/api/system/profile';

const otpResetInfo = ref({
  enable: false,
  otpUrl: '',
  username: '',
});

const qrcodeText = ref('');
const qrcode = useQRCode(qrcodeText, {
  errorCorrectionLevel: 'H',
  margin: 2,
});

const [BasicForm, formApi] = useVbenForm({
  actionWrapperClass: 'text-left ml-[98px] mb-[16px] mt-[16px]',
  commonConfig: {
    labelWidth: 100,
  },
  handleSubmit,
  resetButtonOptions: {
    show: false,
  },
  schema: [
    {
      component: 'InputNumber',
      componentProps: {
        class: 'focus:border-primary w-full',
        placeholder: $t('ui.captcha.optInputPlaceholder'),
        allowClear: true,
      },
      fieldName: 'otpCode',
      defaultValue: undefined,
      label: $t('authentication.otpCode'),
      rules: z
        .number({ message: $t('ui.captcha.optInputPlaceholder') })
        .min(100_000, { message: $t('ui.captcha.optInputPlaceholder') }),
    },
  ],
  submitButtonOptions: {
    content: $t('profile.mfaReset'),
  },
});

function buttonLoading(loading: boolean) {
  formApi.setState((prev) => ({
    ...prev,
    submitButtonOptions: { ...prev.submitButtonOptions, loading },
  }));
}

async function handleSubmit(values: Recordable<any>) {
  try {
    buttonLoading(true);

    await resetOtp(values.otpCode);
    otpResetInfo.value.enable = false;
  } catch (error) {
    console.error(error);
  } finally {
    buttonLoading(false);
  }
}

function handleResetOtp() {
  Modal.confirm({
    title: $t('pages.common.tip'),
    okType: 'danger',
    content: $t('profile.mfaResetTip'),
    centered: true,
    onOk: async () => {
      const resp = await preResetOtp();
      qrcodeText.value = resp;
      otpResetInfo.value.enable = true;
      formApi.resetForm();
    },
  });
}

const loading = ref(false);
onMounted(async () => {
  loading.value = true;

  const resp = await userProfile();
  const { user } = resp;
  otpResetInfo.value.username = user.userName;
  otpResetInfo.value.otpUrl = user.otpUrl;
  // 为0 则未开启mfa
  otpResetInfo.value.enable = user.optSecretStatus === 0;
  qrcodeText.value = otpResetInfo.value.otpUrl;

  loading.value = false;
});
</script>

<template>
  <Skeleton :loading="loading">
    <div v-if="!otpResetInfo.enable" class="mt-[16px] w-full">
      <div class="flex flex-1 items-center justify-between">
        <div class="flex items-center gap-3">
          <div class="flex-1 text-[16px] text-xl font-bold text-[#30343D]">
            {{ $t('profile.mfaStatus') }}
          </div>
          <div>
            <Tag color="success"> {{ $t('pages.common.statusActive') }}</Tag>
          </div>
        </div>

        <Button class="ml-[10px]" type="primary" @click="handleResetOtp">
          {{ $t('pages.common.reset') }}
        </Button>
      </div>
    </div>
    <div v-else class="mt-[16px] md:w-full lg:w-1/2 2xl:w-2/5">
      <div class="ml-[105px]">
        <img :src="qrcode" alt="qrcode" class="pointer-events-none mb-2 w-40" />
      </div>
      <BasicForm />
    </div>
  </Skeleton>
</template>

<style scoped>
:deep(p[role='alert']) {
  bottom: -0.75rem;
}
</style>

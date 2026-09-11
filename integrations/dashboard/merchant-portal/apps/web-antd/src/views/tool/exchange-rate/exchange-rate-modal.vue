<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { cloneDeep } from '@vben/utils';

import { useVbenForm } from '#/adapter/form';
import { exchangeRateAdd } from '#/api/tool/exchange-rate';

import { modalSchema } from './data';

const emit = defineEmits<{ reload: [] }>();

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      class: 'w-full',
      allowClear: true,
    },
  },
  schema: modalSchema(),
  showDefaultActions: false,
});

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  title: '汇率新增',
  onCancel: handleCancel,
  onConfirm: handleConfirm,
});

async function handleConfirm() {
  try {
    modalApi.modalLoading(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    await exchangeRateAdd(data);
    emit('reload');
    await handleCancel();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.modalLoading(false);
  }
}

async function handleCancel() {
  modalApi.close();
  await formApi.resetForm();
}
</script>

<template>
  <BasicModal class="w-[550px]">
    <BasicForm />
  </BasicModal>
</template>

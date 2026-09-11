<script setup lang="ts">
import type { ListDimension, ListEntry, ListType } from '#/api/risk/model';

import { reactive } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Form,
  FormItem,
  Input,
  message,
  Select,
  Textarea,
} from 'ant-design-vue';

import { listEntryAdd } from '#/api/risk';

const emit = defineEmits<{ reload: [] }>();

interface FormState {
  listType?: ListType;
  dimension: ListDimension;
  value: string;
  reason?: string;
}

const formState = reactive<FormState>({
  listType: undefined,
  dimension: 'EMAIL',
  value: '',
  reason: undefined,
});

function resetForm() {
  formState.dimension = 'EMAIL';
  formState.value = '';
  formState.reason = undefined;
}

const [BasicModal, modalApi] = useVbenModal({
  class: 'w-[520px]',
  closeOnClickModal: false,
  fullscreenButton: false,
  onConfirm: handleConfirm,
  onClosed: resetForm,
  onOpenChange(isOpen) {
    if (!isOpen) return;
    const data = modalApi.getData() as null | { listType?: ListType };
    formState.listType = data?.listType;
  },
});

async function handleConfirm() {
  if (!formState.listType) {
    message.error('listType missing');
    return;
  }
  if (!formState.value?.trim()) {
    message.error('Value required');
    return;
  }
  const payload: ListEntry = {
    listType: formState.listType,
    dimension: formState.dimension,
    value: formState.value.trim(),
    reason: formState.reason?.trim() || undefined,
  };
  try {
    modalApi.lock(true);
    await listEntryAdd(payload);
    message.success($t('page.riskControl.listsPage.addModal.success'));
    emit('reload');
    modalApi.close();
  } finally {
    modalApi.lock(false);
  }
}

const dimensionOptions = [
  {
    value: 'CUSTOMER_ID',
    label: $t('page.riskControl.listDimension.customer_id'),
  },
  { value: 'EMAIL', label: $t('page.riskControl.listDimension.email') },
  { value: 'BIN', label: $t('page.riskControl.listDimension.bin') },
  { value: 'IP', label: $t('page.riskControl.listDimension.ip') },
  {
    value: 'DEVICE_FINGERPRINT',
    label: $t('page.riskControl.listDimension.device_fingerprint'),
  },
];
</script>

<template>
  <BasicModal :title="$t('page.riskControl.listsPage.addModal.title')">
    <Form layout="vertical">
      <FormItem :label="$t('page.riskControl.listsPage.columns.dimension')">
        <Select
          v-model:value="formState.dimension"
          :options="dimensionOptions"
        />
      </FormItem>
      <FormItem
        :label="$t('page.riskControl.listsPage.columns.value')"
        required
      >
        <Input v-model:value="formState.value" />
      </FormItem>
      <FormItem :label="$t('page.riskControl.listsPage.addModal.reason')">
        <Textarea v-model:value="formState.reason" :rows="3" />
      </FormItem>
    </Form>
  </BasicModal>
</template>

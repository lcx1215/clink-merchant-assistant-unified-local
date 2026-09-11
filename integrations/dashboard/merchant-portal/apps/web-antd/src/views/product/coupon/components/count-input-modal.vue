<script setup lang="ts">
import { computed, ref } from 'vue';

import { useVbenModal, z } from '@vben/common-ui';

import { useVbenForm } from '#/adapter/form';
import { $t } from '#/locales';

const emit = defineEmits<{
  confirm: [count: number];
}>();

const title = computed(() => $t('product.promoCode.add'));

const MAX_COUNT = 20;
const currentCount = ref(1);
const [Modal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    const { count } = modalApi.getData() as { count: number };
    currentCount.value = count;
    formApi.updateSchema([
      {
        fieldName: 'count',
        componentProps: {
          min: 1,
          max: MAX_COUNT - count,
        },
      },
    ]);
  },
  onConfirm: handleConfirm,
  onClosed() {
    formApi.resetForm();
    currentCount.value = 1;
  },
});

const [Form, formApi] = useVbenForm({
  showDefaultActions: false,
  layout: 'vertical',
  schema: [
    {
      fieldName: 'count',
      component: 'InputNumber',
      label: $t('product.promoCode.count'),
      defaultValue: 1,
      rules: z.number().min(1).or(z.null()),
      componentProps: {
        class: 'w-full',
      },
    },
  ],
});

async function handleConfirm() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = await formApi.getValues();
    const count = data.count as number;
    emit('confirm', count);
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}
</script>

<template>
  <Modal :title="title">
    <Form />
    <div class="text-[14px]" :style="{ color: '#1a1a1a99' }">
      {{ $t('product.promoCode.alsoAdd', { count: MAX_COUNT - currentCount }) }}
    </div>
  </Modal>
</template>

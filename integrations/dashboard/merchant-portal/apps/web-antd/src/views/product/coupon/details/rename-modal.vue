<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';

import { cloneDeep } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { couponInfo, couponRename } from '#/api/product/coupon';
import { $t } from '#/locales';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

const emit = defineEmits<{ reload: [] }>();

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 80,
  },
  schema: [
    {
      fieldName: 'couponId',
      component: 'Input',
      dependencies: {
        triggerFields: [''],
        show: false,
      },
    },
    {
      fieldName: 'name',
      component: 'Input',
      label: $t('product.coupon.name'),
      rules: 'required',
      componentProps: {
        showCount: true,
        maxlength: 40,
      },
    },
  ],
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [Modal, modalApi] = useVbenModal({
  title: $t('product.coupon.rename.title'),
  fullscreenButton: false,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id: string };
    const record = await couponInfo(id);
    await formApi.setValues({
      name: record.couponName,
      couponId: id,
    });
    await markInitialized();

    modalApi.modalLoading(false);
  },
});

async function handleConfirm() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = cloneDeep(await formApi.getValues());
    await couponRename(data as any);
    resetInitialized();
    emit('reload');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  await formApi.resetForm();
  resetInitialized();
}
</script>

<template>
  <Modal>
    <BasicForm />
  </Modal>
</template>

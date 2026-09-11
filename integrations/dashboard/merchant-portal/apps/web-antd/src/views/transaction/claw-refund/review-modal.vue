<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { useVbenForm } from '#/adapter/form';

import { clawRefundReview } from './api';

const emit = defineEmits<{ reload: [] }>();

const reviewOptions = [
  { label: $t('transaction.clawRefund.approve'), value: 'approve' },
  { label: $t('transaction.clawRefund.reject'), value: 'reject' },
];

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    componentProps: {
      class: 'w-full',
    },
  },
  schema: [
    {
      fieldName: 'refundOrderId',
      component: 'Input',
      dependencies: {
        show: false,
        triggerFields: [''],
      },
      rules: 'required',
    },
    {
      fieldName: 'orderId',
      component: 'Input',
      label: $t('transaction.orderId'),
      componentProps: {
        disabled: true,
      },
    },
    {
      fieldName: 'refundAmountText',
      component: 'Input',
      label: $t('transaction.clawRefund.refundAmount'),
      componentProps: {
        disabled: true,
      },
    },
    {
      fieldName: 'reviewResult',
      component: 'Select',
      label: $t('transaction.clawRefund.reviewResult'),
      componentProps: {
        options: reviewOptions,
      },
      rules: 'selectRequired',
    },
    {
      fieldName: 'reviewRemark',
      component: 'Textarea',
      label: $t('transaction.clawRefund.reviewRemark'),
      componentProps: {
        maxlength: 200,
        rows: 4,
        showCount: true,
      },
    },
  ],
  showDefaultActions: false,
});

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }

    const { orderId, refundAmountText, refundOrderId } = modalApi.getData() as {
      orderId?: string;
      refundAmountText?: string;
      refundOrderId?: string;
    };

    modalApi.modalLoading(true);
    await formApi.setValues({
      orderId,
      refundAmountText,
      refundOrderId,
      reviewRemark: undefined,
      reviewResult: undefined,
    });
    modalApi.modalLoading(false);
    return null;
  },
});

async function handleConfirm() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();

    if (!valid) {
      return;
    }

    const values = await formApi.getValues<{
      refundOrderId: string;
      reviewRemark?: string;
      reviewResult: 'approve' | 'reject';
    }>();

    await clawRefundReview({
      refundOrderId: values.refundOrderId,
      approved: values.reviewResult === 'approve',
      reviewRemark: values.reviewRemark,
    });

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
}
</script>

<template>
  <BasicModal
    :title="$t('transaction.clawRefund.reviewTitle')"
    class="w-[520px]"
  >
    <BasicForm />
  </BasicModal>
</template>

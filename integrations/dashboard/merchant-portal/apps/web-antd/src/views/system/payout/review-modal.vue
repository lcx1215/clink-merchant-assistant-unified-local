<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { useVbenForm } from '#/adapter/form';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { reviewBank } from '#/api/tool/bank';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

const emit = defineEmits<{ reload: [] }>();

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      class: 'w-full',
    },
  },
  schema: [
    {
      fieldName: 'merchantSettlementId',
      component: 'Input',
      dependencies: {
        show: false,
        triggerFields: [''],
      },
      rules: 'required',
    },
    {
      fieldName: 'status',
      component: 'Select',
      label: '审核结果',
      componentProps: {
        getPopupContainer,
      },
      rules: 'selectRequired',
    },
    {
      fieldName: 'reviewFailMessage',
      component: 'Textarea',
      label: '审核失败原因',
      dependencies: {
        // 审核失败才显示
        if: (model) => model?.status === '2',
        triggerFields: ['status'],
      },
      rules: 'required',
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

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { id } = modalApi.getData() as { id?: number | string };

    await formApi.setFieldValue('merchantSettlementId', id);

    const dictOptions = await dictDataInfo(
      DictEnum.merchant_settlement_account_status,
    );
    const options = dictOptions
      .filter((item) => item.dictValue !== '0')
      .map((item) => ({
        label: item.dictLabel,
        value: item.dictValue,
      }));
    formApi.updateSchema([
      { fieldName: 'status', componentProps: { options } },
    ]);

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
    console.log(data);
    // 成功 不需要信息
    if (data.status === '1') {
      Reflect.deleteProperty(data, 'reviewFailMessage');
    }
    await reviewBank(data);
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
  <BasicModal title="审核" class="w-[550px]">
    <BasicForm />
  </BasicModal>
</template>

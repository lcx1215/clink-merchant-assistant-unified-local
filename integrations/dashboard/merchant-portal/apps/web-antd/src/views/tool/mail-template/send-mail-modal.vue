<script setup lang="ts">
import type { VbenFormSchema } from '#/adapter/form';

import { useVbenModal, z } from '@vben/common-ui';

import { cloneDeep, omit } from 'lodash-es';

import { useVbenForm } from '#/adapter/form';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { getMailTemplateRequiredParams, sendTestEmail } from './api';

const [BasicForm, formApi] = useVbenForm({
  schema: [
    {
      fieldName: 'templateName',
      component: 'Input',
      label: '模板名称',
      rules: 'required',
      componentProps: {
        disabled: true,
      },
    },
    {
      fieldName: 'email',
      component: 'Input',
      label: '收件人邮箱',
      rules: z.string().email(),
    },
  ],
  layout: 'vertical',
  showDefaultActions: false,
});

const { onBeforeClose, markInitialized, resetInitialized } = useBeforeCloseDiff(
  {
    initializedGetter: defaultFormValueGetter(formApi),
    currentGetter: defaultFormValueGetter(formApi),
  },
);

const [BasicModal, modalApi] = useVbenModal({
  title: '发送邮件测试',
  fullscreenButton: false,
  // 必须销毁 否则schema会一直append
  destroyOnClose: true,
  onBeforeClose,
  onClosed: handleClosed,
  onConfirm: handleConfirm,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { templateName } = modalApi.getData() as { templateName: string };
    const fields = await getMailTemplateRequiredParams(templateName);
    // 构建动态参数
    const dynamicFields = fields.map((item) => {
      const schema: VbenFormSchema = {
        fieldName: item,
        component: 'Input',
        label: item,
        rules: 'required',
      };
      return schema;
    });
    formApi.setState((prev) => ({
      ...prev,
      schema: [...(prev.schema ?? []), ...dynamicFields],
    }));

    formApi.setFieldValue('templateName', templateName);
    fields.forEach((item) => {
      formApi.setFieldValue(item, item);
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

    const requestData = {
      templateName: data.templateName,
      email: data.email,
      // 其他参数 json字符串
      templateData: JSON.stringify(omit(data, ['templateName', 'email'])),
    };
    await sendTestEmail(requestData);

    resetInitialized();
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
  <BasicModal>
    <BasicForm />
  </BasicModal>
</template>

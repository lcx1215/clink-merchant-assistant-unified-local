<script setup lang="ts">
import type { DictData } from '#/api/system/dict/dict-data-model';

import { ref, shallowRef } from 'vue';
import { useRoute } from 'vue-router';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import { useVbenForm } from '#/adapter/form';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { $t } from '#/locales';

import {
  formFieldRequiredForMerchant,
  formFieldRequiredForPlatform,
} from './api';

const emit = defineEmits<{
  select: [paymentMethod: string, otherExtraData: Record<string, string>];
}>();

const route = useRoute();
const getFormFieldsApi = route.path.includes('/platform')
  ? formFieldRequiredForPlatform
  : formFieldRequiredForMerchant;

const channelCodeRef = ref('');
const lastFieldsRef = ref<string[]>([]);
const formFieldsOptions = shallowRef<DictData[]>([]);
const [Modal, modalApi] = useVbenModal({
  fullscreenButton: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const { paymentMethodList, channelCode } = modalApi.getData() as {
      channelCode: string;
      paymentMethodList: string[];
    };
    console.log(paymentMethodList);
    channelCodeRef.value = channelCode;

    // 获取字典
    const [paymentDictResp, formFieldsResp] = await Promise.all([
      dictDataInfo(DictEnum.payment_method_type),
      dictDataInfo(DictEnum.channel_properties_config_form_field),
    ]);
    formFieldsOptions.value = formFieldsResp;

    const filterResp = paymentDictResp.filter((item) =>
      paymentMethodList.includes(item.dictValue),
    );
    // 更新表单选项
    formApi.updateSchema([
      {
        fieldName: 'paymentMethod',
        componentProps: {
          options: filterResp.map((item) => ({
            label: item.dictLabel,
            value: item.dictValue,
          })),
        },
      },
    ]);

    modalApi.modalLoading(false);
  },
  onConfirm: handleSubmit,
  onClosed: onClose,
});

const [VbenForm, formApi] = useVbenForm({
  layout: 'vertical',
  schema: [
    {
      fieldName: 'paymentMethod',
      label: $t('merchant.paymentType.table.paymentMethod'),
      component: 'Select',
      componentProps: {
        class: 'w-full',
        getPopupContainer,
        onSelect: async (v: string) => {
          // 移除旧的字段
          formApi.removeSchemaByFields(lastFieldsRef.value);
          // 获取新的字段
          const resp = await getFormFieldsApi({
            channelCode: channelCodeRef.value,
            paymentMethod: v,
          });

          const { allowedFields } = resp;
          lastFieldsRef.value = allowedFields;
          // 渲染
          if (allowedFields && allowedFields.length > 0) {
            formApi.setState((prev) => ({
              ...prev,
              schema: [
                ...(prev.schema ?? []),
                // 新的字段
                ...allowedFields.map((field) => {
                  // 做国际化处理
                  const label =
                    formFieldsOptions.value.find(
                      (item) => item.dictValue === field,
                    )?.dictLabel ?? field;
                  return {
                    fieldName: field,
                    label,
                    component: 'Input',
                    componentProps: {
                      class: 'w-full',
                    },
                    rules: 'required',
                  };
                }),
              ],
            }));
          }
        },
      },
      rules: 'selectRequired',
    },
  ],
  showDefaultActions: false,
});

async function handleSubmit() {
  try {
    modalApi.lock(true);
    const { valid } = await formApi.validate();
    if (!valid) {
      return;
    }
    const data = await formApi.getValues();
    const { paymentMethod, ...rest } = data;
    emit('select', paymentMethod, rest);
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

function onClose() {
  modalApi.close();
  formApi.resetForm();
  formApi.removeSchemaByFields(lastFieldsRef.value);
  channelCodeRef.value = '';
  lastFieldsRef.value = [];
}
</script>

<template>
  <Modal :title="$t('merchant.paymentType.table.add')" class="min-h-[500px]">
    <VbenForm />
  </Modal>
</template>

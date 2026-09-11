<script setup lang="ts">
import type { BaseProperties, BasePropertiesUpdate } from './api/model';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { useVbenForm } from '#/adapter/form';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { $t } from '#/locales';
import { countryOptions } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';
import { defaultFormValueGetter, useBeforeCloseDiff } from '#/utils/popup';

import { ALL_VALUE, allOption } from './common';
import { handleSearchLabelAndValue } from './hook';

interface Props {
  infoApi: (routingPropertiesId: string) => Promise<any>;
  addApi: (data: any) => Promise<any>;
  updateApi: (data: any) => Promise<any>;
}

const props = defineProps<Props>();

const emit = defineEmits<{ reload: [] }>();

const isUpdate = ref(false);
const title = computed(() => {
  return isUpdate.value ? $t('pages.common.edit') : $t('pages.common.add');
});

function countryOptionsWithAll() {
  return [allOption, ...countryOptions()];
}

function handleAllOrValueChange(v: string[], field: string) {
  console.log(v);
  // 已经选择了其他的项目
  if (v.length >= 2 && v.includes(ALL_VALUE)) {
    formApi.setFieldValue(
      field,
      v.filter((item) => item !== ALL_VALUE),
    );
    // 选中all 的情况
    if (v[v.length - 1] === ALL_VALUE) {
      formApi.setFieldValue(field, [ALL_VALUE]);
    }
  }
}

const [BasicForm, formApi] = useVbenForm({
  layout: 'vertical',
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      getPopupContainer,
      class: 'w-full',
      showSearch: true,
      optionFilterProp: 'label',
      mode: 'multiple',
    },
  },
  schema: [
    {
      component: 'Select',
      fieldName: 'paymentMethod',
      label: $t('merchant.route.paymentmethod'),
      defaultValue: [ALL_VALUE],
      componentProps: {
        onChange: (v: string[]) => handleAllOrValueChange(v, 'paymentMethod'),
        showSearch: true,
        optionFilterProp: 'label',
      },
      rules: 'selectRequired',
    },
    {
      component: 'Select',
      fieldName: 'schema',
      label: $t('merchant.route.cardType'),
      defaultValue: [ALL_VALUE],
      componentProps: {
        onChange: (v: string[]) => handleAllOrValueChange(v, 'schema'),
        showSearch: true,
        optionFilterProp: 'label',
      },
      rules: 'selectRequired',
    },
    {
      component: 'Select',
      fieldName: 'currency',
      label: $t('merchant.route.currency'),
      defaultValue: [ALL_VALUE],
      componentProps: {
        onChange: (v: string[]) => handleAllOrValueChange(v, 'currency'),
        showSearch: true,
        optionFilterProp: 'label',
        listHeight: 200,
      },
      rules: 'selectRequired',
    },
    {
      component: 'Select',
      fieldName: 'country',
      label: $t('merchant.route.country'),
      componentProps: {
        options: countryOptionsWithAll(),
        onChange: (v: string[]) => handleAllOrValueChange(v, 'country'),
        showSearch: true,
        optionFilterProp: 'label',
        filterOption: handleSearchLabelAndValue,
      },
      defaultValue: [ALL_VALUE],
      rules: 'selectRequired',
    },
    {
      label: $t('merchant.route.status'),
      component: 'RadioGroup',
      fieldName: 'isActive',
      componentProps: {
        options: getDictOptions(DictEnum.routing_properties_status, true),
        optionType: 'button',
        buttonStyle: 'solid',
      },
      defaultValue: 1,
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

async function setupSelectOptions() {
  const [payMethods, cardSchemas, currencyTypes] = await Promise.all([
    dictDataInfo(DictEnum.payment_method_type),
    dictDataInfo(DictEnum.card_scheme_type),
    dictDataInfo(DictEnum.currency_type),
  ]);
  const payMethodsOptions = payMethods.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  payMethodsOptions.unshift(allOption);

  const cardSchemasOptions = cardSchemas.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  cardSchemasOptions.unshift(allOption);

  const currencyTypesOptions = currencyTypes.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  currencyTypesOptions.unshift(allOption);

  formApi.updateSchema([
    {
      fieldName: 'paymentMethod',
      componentProps: { options: payMethodsOptions },
    },
    {
      fieldName: 'schema',
      componentProps: { options: cardSchemasOptions },
    },
    {
      fieldName: 'currency',
      componentProps: { options: currencyTypesOptions },
    },
  ]);
}

interface ModalData {
  routingPropertiesId?: string;
  channelConfigId: string;
  channelCode: string;
}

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

    const { routingPropertiesId } = modalApi.getData() as ModalData;
    isUpdate.value = !!routingPropertiesId;

    console.log(modalApi.getData());

    if (isUpdate.value && routingPropertiesId) {
      const record = await props.infoApi(routingPropertiesId);

      const transform = {
        paymentMethod: record.paymentMethodList,
        schema: record.cardSchemeList,
        currency: record.currencyList,
        country: record.countryCodeList,
        isActive: record.isActive,
      };

      await formApi.setValues(transform);
    }
    await setupSelectOptions();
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

    const { channelConfigId, channelCode, routingPropertiesId } =
      modalApi.getData() as ModalData;
    const requestData: BaseProperties = {
      channelConfigId,
      channelCode,
      paymentMethodList: data.paymentMethod,
      cardSchemeList: data.schema,
      currencyList: data.currency,
      countryCodeList: data.country,
      isActive: data.isActive,
    };

    if (isUpdate.value) {
      const updateData: BasePropertiesUpdate = {
        ...requestData,
        routingPropertiesId: routingPropertiesId!,
      };
      await props.updateApi(updateData);
    } else {
      await props.addApi(requestData);
    }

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
  <BasicModal :title="title" class="w-[550px]">
    <BasicForm />
  </BasicModal>
</template>

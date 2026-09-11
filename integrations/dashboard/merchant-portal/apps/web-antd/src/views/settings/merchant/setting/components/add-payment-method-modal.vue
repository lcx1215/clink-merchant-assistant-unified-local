<script setup lang="ts">
import { useVbenModal } from '@vben/common-ui';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { useVbenForm } from '#/adapter/form';
import { countryOptions } from '#/utils/country';

import { CANADAStateOptions, USAStateOptions } from './state';

// 需要填写地址的国家
const needAddressCountryList = new Set(['AU', 'CA', 'GB', 'NZ', 'US']);

const countryOptionsMap = {
  US: USAStateOptions,
  CA: CANADAStateOptions,
};

/**
 * 美国/加拿大需要选择地址
 */
const needSelectRegionCountry = Object.keys(countryOptionsMap);

type Keys = keyof typeof countryOptionsMap;

const [BasicModal, modalApi] = useVbenModal({
  title: 'Add Payment Methods',
  fullscreenButton: false,
  onConfirm: handleSubmit,
});

const [BasicForm, formApi] = useVbenForm({
  commonConfig: {
    formItemClass: 'col-span-2',
    componentProps: {
      class: 'w-full',
      allowClear: true,
    },
  },
  wrapperClass: 'grid-cols-2 gap-x-4',
  layout: 'vertical',
  schema: [
    {
      fieldName: 'cardNumber',
      label: 'Card Number',
      component: 'Input',
      rules: 'required',
    },
    {
      fieldName: 'Valid period',
      label: 'Expiry',
      component: 'DatePicker',
      rules: 'required',
      formItemClass: 'col-span-1',
      componentProps: {
        format: ['MM/YY', 'MMYY'],
        picker: 'month',
      },
    },
    {
      fieldName: 'CVV',
      label: 'CVV',
      component: 'Input',
      rules: 'required',
      formItemClass: 'col-span-1',
    },
    {
      fieldName: 'Cardholder name',
      label: 'Cardholder name',
      component: 'Input',
      rules: 'required',
    },
    {
      fieldName: 'country',
      label: 'Country',
      component: 'Select',
      rules: 'selectRequired',
      componentProps: {
        options: countryOptions(),
        getPopupContainer,
        showSearch: true,
        optionFilterProp: 'label',
      },
      dependencies: {
        trigger: (model) => {
          // 切换国家 清空已选择
          if (model.region) {
            model.region = undefined;
          }
        },
        triggerFields: ['country'],
      },
    },
    // 美国/加拿大需要选择地址
    {
      fieldName: 'region',
      label: 'Region',
      component: 'Select',
      rules: 'selectRequired',
      dependencies: {
        if: (model) =>
          needAddressCountryList.has(model.country) &&
          needSelectRegionCountry.includes(model.country),
        componentProps: (model) => {
          const options = countryOptionsMap[model.country as Keys];
          return {
            options,
            getPopupContainer,
            showSearch: true,
            optionFilterProp: 'label',
          };
        },
        triggerFields: ['country'],
      },
    },
    // 其他 手输
    {
      fieldName: 'region',
      label: 'Region',
      component: 'Input',
      rules: 'required',
      dependencies: {
        if: (model) =>
          needAddressCountryList.has(model.country) &&
          !needSelectRegionCountry.includes(model.country),
        triggerFields: ['country'],
      },
    },
    {
      fieldName: 'city',
      label: 'City',
      component: 'Input',
      rules: 'required',
      dependencies: {
        if: (model) => needAddressCountryList.has(model.country),
        triggerFields: ['country'],
      },
    },
    {
      fieldName: 'line1',
      label: 'Line1',
      component: 'Input',
      rules: 'required',
      dependencies: {
        if: (model) => needAddressCountryList.has(model.country),
        triggerFields: ['country'],
      },
    },
    {
      fieldName: 'line2',
      label: 'Line2',
      component: 'Input',
      rules: 'required',
      dependencies: {
        if: (model) => needAddressCountryList.has(model.country),
        triggerFields: ['country'],
      },
    },
    {
      fieldName: 'postalCode',
      label: 'Postal Code',
      component: 'Input',
      rules: 'required',
      dependencies: {
        if: (model) => needAddressCountryList.has(model.country),
        triggerFields: ['country'],
      },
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
    const data = cloneDeep(await formApi.getValues());
    console.log(data);
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}
</script>

<template>
  <BasicModal>
    <BasicForm />
  </BasicModal>
</template>

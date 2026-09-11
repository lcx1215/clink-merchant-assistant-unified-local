import type { SelectProps } from 'ant-design-vue';

import { onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';

import { dictDataInfo } from '#/api/system/dict/dict-data';

import { allOption } from './common';

export interface Option {
  label: string;
  value: string;
}

export function useRouteDictOptions() {
  const currencyOptions = ref<Option[]>([]);
  const typeOptions = ref<Option[]>([]);
  const routeCardOptions = ref<Option[]>([]);
  const paymentMethodTypeOptions = ref<Option[]>([]);
  const loadDone = ref(false);

  onMounted(async () => {
    const [cardTypes, currencyTypes, routeCards, paymentMethodTypes] =
      await Promise.all([
        dictDataInfo(DictEnum.card_type),
        dictDataInfo(DictEnum.currency_type),
        dictDataInfo(DictEnum.route_card_usage),
        dictDataInfo(DictEnum.payment_method_type),
      ]);

    const cardTypeOptions = cardTypes.map((item) => ({
      label: item.dictLabel,
      value: item.dictValue,
    }));
    cardTypeOptions.unshift(allOption);
    typeOptions.value = cardTypeOptions;

    // 币种
    const currencyTypesOptions = currencyTypes.map((item) => ({
      label: item.dictLabel,
      value: item.dictValue,
    }));
    currencyTypesOptions.unshift(allOption);
    currencyOptions.value = currencyTypesOptions;

    // 绑卡用途
    const routeCardOp = routeCards.map((item) => ({
      label: item.dictLabel,
      value: item.dictValue,
    }));
    routeCardOp.unshift(allOption);
    routeCardOptions.value = routeCardOp;

    // 支付方式
    const paymentMethodTypeOptions1 = paymentMethodTypes.map((item) => ({
      label: item.dictLabel,
      value: item.dictValue,
    }));
    paymentMethodTypeOptions1.unshift(allOption);
    paymentMethodTypeOptions.value = paymentMethodTypeOptions1;

    loadDone.value = true;
  });

  return {
    currencyOptions,
    typeOptions,
    routeCardOptions,
    loadDone,
    paymentMethodTypeOptions,
  };
}

/**
 * 支持key/value搜索
 * @param v v
 * @param option option
 * @returns boolean
 */
export const handleSearchLabelAndValue: Exclude<
  SelectProps['filterOption'],
  boolean
> = (v, option) => {
  const current = v.toLocaleLowerCase();
  const label = option?.label?.toString().toLocaleLowerCase();
  const value = option?.value?.toString().toLocaleLowerCase();
  if (label?.includes(current) || value?.includes(current)) {
    return true;
  }
  return false;
};

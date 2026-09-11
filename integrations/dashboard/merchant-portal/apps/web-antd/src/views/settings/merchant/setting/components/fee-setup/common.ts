import type { Rule } from 'ant-design-vue/es/form';
import type { Dayjs } from 'dayjs';

import { computed } from 'vue';
import { useRoute } from 'vue-router';

import { $t } from '@vben/locales';

import dayjs from 'dayjs';

import { currencyOptions } from '#/views/product/currency';

export const disabledDate = (current: Dayjs) => {
  return current && current.isBefore(dayjs().subtract(1, 'days'));
};

/**
 * computed保证语言切换能正常
 */
export const dateRules = computed<Rule[]>(() => {
  return [
    { required: true, message: $t('ui.formRules.selectRequired') },
    {
      required: true,
      message: $t('merchant.fee.effectiveTimeRequired'),
      validator: (_, current) => {
        // 是否在今天日期之前
        const isBeforeDate = dayjs(current).isBefore(
          dayjs().subtract(1, 'days'),
        );
        if (isBeforeDate) {
          return Promise.reject(
            new Error($t('merchant.fee.effectiveTimeRequired')),
          );
        }
        return Promise.resolve();
      },
    },
  ];
});

/**
 * 从路径获取merchantId
 * @returns merchantId
 */
export function usePathMerchantId() {
  const route = useRoute();
  const merchantId = route.params.id as string;
  return merchantId;
}

export function currencyRules(currency: string) {
  const rule: Rule = {
    required: true,
    validator(_, value) {
      const v = String(value);

      // 获取货币允许的小数点
      const currencyInfo = currencyOptions.find(
        (item) => item.value === currency,
      );

      if (!currencyInfo || !v) {
        return Promise.reject($t('ui.formRules.required'));
      }

      // 先校验数字
      // 判断是否为`数字/带小数数字`
      if (!/^\d+(?:\.\d+)?$/.test(v)) {
        return Promise.reject($t('product.productCurrencyValidation'));
      }

      // 判断是否符合小数点要求
      const minUnit = currencyInfo.minUnit;
      // 需要判断value不能带小数点的情况 即minUnit为0
      // 小数点为0 校验是否为纯数字
      if (minUnit === 0 && !/^\d+$/.test(v)) {
        return Promise.reject($t('product.productCurrencyValidation'));
      }
      // 不需要校验小数点
      if (minUnit !== 0) {
        // 判断是否符合小数点要求
        const valid = new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(v);
        if (!valid) {
          return Promise.reject($t('product.productCurrencyValidation'));
        }
      }

      return Promise.resolve();
    },
  };

  return [rule];
}

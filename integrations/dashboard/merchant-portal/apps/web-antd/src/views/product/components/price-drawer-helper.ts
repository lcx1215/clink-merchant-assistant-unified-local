/* eslint-disable @typescript-eslint/no-non-null-assertion */
import type { useVbenForm } from '#/adapter/form';
import type { PriceConfigResp } from '#/api/product/model';

import { z } from '#/adapter/form';
import { $t } from '#/locales';

import { currencyOptions } from '../currency';

/**
 * 天数校验规则
 */
export async function setupFreeTrialDaysRule(
  resp: PriceConfigResp,
  formApi: ReturnType<typeof useVbenForm>['1'],
) {
  formApi.updateSchema([
    {
      fieldName: 'trialDays',
      dependencies: {
        if: (values) => values.hasTrial && values.priceType === 'SUBSCRIBE',
        triggerFields: ['hasTrial', 'priceType', 'trialDays'],
        rules: (model) => {
          return z.string().refine(
            () => {
              const v = model.trialDays ?? '';
              // 判断是否为数字
              if (!/^\d+$/.test(v)) {
                return false;
              }
              const numberV = Number(v);
              if (
                numberV <= resp.productFreeTrialMinDays ||
                numberV >= resp.productFreeTrialMaxDays
              ) {
                return false;
              }
              return true;
            },
            $t('product.freeSubscriptionDaysValidation', [
              resp.productFreeTrialMinDays,
              resp.productFreeTrialMaxDays,
            ]),
          );
        },
      },
    },
  ]);
}

/**
 * 币种最大金额限制
 * @param config 币种配置
 */
export async function setupCurrencyLimit(
  config: PriceConfigResp,
  formApi: ReturnType<typeof useVbenForm>['1'],
) {
  const currencyMinLimitOptions = Object.entries(config.currencyMinAmount).map(
    (item) => ({
      currency: item[0],
      limit: item[1],
    }),
  );
  const currencyMaxLimitOptions = Object.entries(config.currencyMaxAmount).map(
    (item) => ({
      currency: item[0],
      limit: item[1],
    }),
  );
  formApi.updateSchema([
    {
      fieldName: 'unitAmount',
      dependencies: {
        triggerFields: ['unitAmount', 'currency'],
        rules: async (model) => {
          const currencyMinLimit = currencyMinLimitOptions.find(
            (item) => item.currency === model.currency,
          );
          const currencyMaxLimit = currencyMaxLimitOptions.find(
            (item) => item.currency === model.currency,
          );
          // 获取当前币种的最小金额限制
          const minLimit = currencyMinLimit!.limit;
          // 最大允许该币种的金额
          const maxLimit = currencyMaxLimit!.limit;

          // 获取货币允许的小数点
          const currencyInfo = currencyOptions.find(
            (item) => item.value === model.currency,
          );

          return z
            .string({ message: $t('ui.formRules.required') })
            .refine((value) => {
              if (!currencyInfo) {
                return true;
              }
              // 先校验数字
              // 判断是否为`数字/带小数数字`
              if (!/^\d+(?:\.\d+)?$/.test(value)) {
                return false;
              }

              // 判断是否符合小数点要求
              const minUnit = currencyInfo.minUnit;
              // 需要判断value不能带小数点的情况 即minUnit为0
              // 小数点为0 校验是否为纯数字
              if (minUnit === 0) {
                return /^\d+$/.test(value);
              }
              // 判断是否符合小数点要求
              return new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(value);
            }, $t('product.productCurrencyValidation'))
            .refine(
              (value) => {
                const numberV = Number.parseFloat(value);
                return numberV >= minLimit;
              },
              $t('product.priceMinLimit', [model.currency, minLimit]),
            )
            .refine(
              (value) => {
                const numberV = Number.parseFloat(value);
                return numberV < maxLimit;
              },
              $t('product.priceMaxLimit', [model.currency, maxLimit]),
            );
        },
      },
    },
  ]);
}

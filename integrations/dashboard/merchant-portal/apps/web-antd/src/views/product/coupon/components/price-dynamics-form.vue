<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { Rule } from 'ant-design-vue/es/form';

import type { CurrencyInput } from '../../components/model';

import { onMounted, ref, useTemplateRef } from 'vue';

import { $t } from '@vben/locales';

import { Form, FormItem } from 'ant-design-vue';
import { uniqueId } from 'lodash-es';

import { priceConfig } from '#/api/product';

import PriceInput2 from '../../components/price-input2.vue';
import { currencyOptions } from '../../currency';

interface Props {
  /**
   * 主币种
   */
  parentCurrency?: string;
  /**
   * 隐藏新增 按钮
   */
  hideAdd?: boolean;
  /**
   * 隐藏 删除 按钮
   */
  hideDelete?: boolean;
  /**
   * 禁用币种切换
   */
  disabledCurrency?: boolean;
  /**
   * 禁用输入框
   */
  disabledInput?: boolean;
}

const props = defineProps<Props>();

const model = defineModel<CurrencyInput[]>('value', {
  required: false,
  default: () => [],
});

const formInstance = useTemplateRef<FormInstance>('formInstance');
async function handleTest() {
  const v = await validatePrice();
  console.log(v);
}

onMounted(async () => {
  const configResp = await priceConfig();

  const currencyMinLimitOptions = Object.entries(
    configResp.currencyMinAmount,
  ).map((item) => ({
    currency: item[0],
    limit: item[1],
  }));

  const currencyMaxLimitOptions = Object.entries(
    configResp.currencyMaxAmount,
  ).map((item) => ({
    currency: item[0],
    limit: item[1],
  }));

  rules.value = [
    {
      required: true,
      validator(_, value) {
        // console.log(value);
        const v = value as CurrencyInput;
        const currencyMinLimit = currencyMinLimitOptions.find(
          (item) => item.currency === v.currency,
        );
        const currencyMaxLimit = currencyMaxLimitOptions.find(
          (item) => item.currency === v.currency,
        );

        const minLimit = currencyMinLimit!.limit;
        // 最大允许该币种的金额
        const maxLimit = currencyMaxLimit!.limit;

        // 获取货币允许的小数点
        const currencyInfo = currencyOptions.find(
          (item) => item.value === v.currency,
        );

        // 判断不能与主币种相同
        if (currencyInfo?.value === props.parentCurrency) {
          return Promise.reject($t('product.equalCurrencyValidation'));
        }
        // 判断相互币种不能相同 需要过滤自己
        if (
          model.value.some(
            (item) => item.currency === v.currency && item._id !== v._id,
          )
        ) {
          return Promise.reject($t('product.equalCurrencyValidation'));
        }

        if (!currencyInfo || !v.unitAmount || !v.currency) {
          return Promise.reject($t('ui.formRules.required'));
        }

        // 先校验数字
        // 判断是否为`数字/带小数数字`
        if (!/^\d+(?:\.\d+)?$/.test(v.unitAmount)) {
          return Promise.reject($t('product.productCurrencyValidation'));
        }

        // 判断是否符合小数点要求
        const minUnit = currencyInfo.minUnit;
        // 需要判断value不能带小数点的情况 即minUnit为0
        // 小数点为0 校验是否为纯数字
        if (minUnit === 0 && !/^\d+$/.test(v.unitAmount)) {
          return Promise.reject($t('product.productCurrencyValidation'));
        }
        // 不需要校验小数点
        if (minUnit !== 0) {
          // 判断是否符合小数点要求
          const valid = new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(
            v.unitAmount,
          );
          if (!valid) {
            return Promise.reject($t('product.productCurrencyValidation'));
          }
        }

        const numberV = Number.parseFloat(v.unitAmount);
        if (numberV > maxLimit) {
          return Promise.reject(
            $t('product.priceMaxLimit', [v.currency, maxLimit]),
          );
        }

        if (numberV < minLimit) {
          return Promise.reject(
            $t('product.priceMinLimit', [v.currency, minLimit]),
          );
        }

        return Promise.resolve();
      },
    },
  ];
});

const rules = ref<Rule[]>([]);

function handleAdd() {
  try {
    // 主币种 + 现有币种
    const current = new Set([
      props.parentCurrency!,
      ...model.value.map((item) => item.currency),
    ]);
    // 剩下的币种 差集
    const allCurrencyList = currencyOptions.find(
      (item) => !current.has(item.value),
    );
    // 获取第一个币种
    const currency = allCurrencyList?.value ?? 'USD';

    model.value.push({
      currency,
      unitAmount: '',
      _id: uniqueId(),
    });
  } catch {
    // TODO: 这里会有大量warning 但是不影响正常运行
  }
}

function handleDelete(id: string) {
  model.value = model.value.filter((item) => item._id !== id);
}

async function validatePrice() {
  if (await formInstance.value?.validate()) {
    return model.value;
  } else {
    throw new Error('error');
  }
}

function setCurrentPrice(priceList: CurrencyInput[]) {
  model.value = priceList;
}

defineExpose({
  validatePrice,
  setCurrentPrice,
});

const isDev = import.meta.env.DEV;
</script>

<template>
  <div class="price-dynamics-form w-full">
    <Form :model="model" ref="formInstance">
      <FormItem
        v-for="(item, index) in model"
        :key="item._id"
        :name="[index]"
        :rules="rules"
      >
        <PriceInput2
          v-model:value="model[index]!"
          :disabled-input="disabledInput"
          :disabled-currency="disabledCurrency"
        />
        <div class="flex h-[32px] items-center justify-end">
          <a-button
            v-if="index > 0 && !hideDelete"
            type="link"
            danger
            @click="handleDelete(item._id)"
          >
            {{ $t('pages.common.delete') }}
          </a-button>
        </div>
      </FormItem>
      <!-- 最多显示currencyOptions.length - 1(主币种)个item -->
      <a-button
        v-if="model.length < currencyOptions.length - 1 && !hideAdd"
        type="dashed"
        @click="handleAdd"
      >
        {{ $t('pages.common.add') }}
      </a-button>
      <a-button v-if="false && isDev" @click="handleTest">测试校验</a-button>
    </Form>
  </div>
</template>

<style lang="scss">
div.price-dynamics-form {
  div:has(> div[role='alert'].ant-form-item-explain) {
    position: absolute;
    top: 36px;
  }

  // 由于已经更改为绝对定位 不需要底部的占位高度
  .ant-form-item {
    margin-bottom: 0 !important;
  }
}
</style>

<script setup lang="ts">
import type { ChangeEvent } from 'ant-design-vue/es/_util/EventInterface';

import type { CurrencyInput } from './model';

import { computed } from 'vue';

import { Form, Input, InputGroup, Select } from 'ant-design-vue';

import { currencyOptions } from '../currency';

interface Props {
  /**
   * 禁用币种选择
   */
  disabledCurrency?: boolean;
  /**
   * 禁用输入框
   */
  disabledInput?: boolean;
}

defineProps<Props>();

const formItemContext = Form.useInjectFormItemContext();

const model = defineModel<CurrencyInput>('value', { required: true });

const currentCurrencySymbol = computed(() => {
  const currentCurrency = model.value.currency;
  const currency = currencyOptions.find(
    (item) => item.value === currentCurrency,
  );
  return currency?.symbol ?? '';
});

function handleUnitAmountChange(e: ChangeEvent) {
  model.value.unitAmount = e.target.value;
  formItemContext.onFieldChange();
}

const handleCurrencyChange = (value: any) => {
  model.value.currency = value;
  // 精度不一致 需要清空
  model.value.unitAmount = undefined;
  formItemContext.onFieldChange();
};
</script>

<template>
  <div>
    <InputGroup class="!flex w-full" compact>
      <Input
        :disabled="disabledInput"
        allow-clear
        :value="model.unitAmount"
        class="!flex flex-1"
        :prefix="currentCurrencySymbol"
        :placeholder="$t('ui.formRules.required')"
        @change="handleUnitAmountChange"
      />
      <Select
        :disabled="disabledCurrency"
        class="w-24"
        :value="model.currency"
        :options="currencyOptions"
        @change="handleCurrencyChange"
      />
    </InputGroup>
  </div>
</template>

<style lang="scss" scoped>
// 与group的框线有重叠 去掉
:deep(.ant-select) {
  border-right-width: 0 !important;
}
</style>

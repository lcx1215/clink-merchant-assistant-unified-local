<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { Rule } from 'ant-design-vue/es/form';

import type { MerchantBalance, MerchantBalanceWithPayout } from '../model';

import { ref } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Form, FormItem, InputNumber, Tag } from 'ant-design-vue';
import BigDecimal from 'decimal.js';
import { debounce } from 'lodash-es';

import { formatCurrencyAmount } from '#/utils/currency';

const emit = defineEmits<{
  calculate: [totalBalance: number];
}>();

const merchantBalanceList = defineModel<MerchantBalanceWithPayout[]>(
  'merchantBalanceList',
  { required: true },
);

const formRef = ref<FormInstance>();

function getRules(merchant: MerchantBalance): Rule[] {
  return [
    { required: true, message: $t('balance.multipleInput.enterPayoutAmount') },
    {
      validator(_rule: Rule, value: number) {
        if (value === undefined || value === null) {
          return Promise.resolve();
        }
        const str = String(value);
        if (str.includes('.') && str.split('.')[1]!.length > 2) {
          return Promise.reject(
            new Error($t('balance.multipleInput.maxTwoDecimals')),
          );
        }
        if (value > merchant.balance) {
          return Promise.reject(
            new Error($t('balance.multipleInput.exceedBalance')),
          );
        }
        return Promise.resolve();
      },
    },
  ];
}

async function validate() {
  return formRef.value?.validate();
}

function resetFields() {
  formRef.value?.resetFields();
}

defineExpose({ validate, resetFields });

const handleChange = debounce(async () => {
  const resp = (await formRef.value?.validate()) as {
    [key: string]: { amount: number };
  };
  console.log(resp);

  const total = new BigDecimal(0);
  Object.values(resp).forEach((value) => {
    const amount = value.amount;
    total.add(new BigDecimal(amount));
  });

  emit('calculate', total.toNumber());
}, 300);

function handleAutoComplate(merchant: MerchantBalanceWithPayout) {
  if (!merchant.payoutAllowed) {
    return;
  }
  merchant.amount = merchant.balance;
  handleChange();
}
</script>

<template>
  <div
    v-if="merchantBalanceList.length > 0"
    id="multiple-input-border"
    :class="cn('rounded-lg border border-gray-200')"
  >
    <div class="border-b border-gray-200 px-4 py-3 font-medium">
      {{ $t('balance.multipleInput.payoutMerchant') }}
    </div>

    <Form ref="formRef" :model="merchantBalanceList" layout="vertical">
      <div
        v-for="(merchant, index) in merchantBalanceList"
        :key="merchant.id"
        class="flex items-center justify-between px-4 py-3"
        :class="{ 'border-t border-gray-100': index > 0 }"
      >
        <div class="flex flex-col gap-1">
          <div class="flex items-center">
            <Tag v-if="merchant.isCurrent" color="processing" :bordered="false">
              {{ $t('balance.multipleInput.current') }}
            </Tag>
            <span class="text-base font-semibold">{{ merchant.name }}</span>
          </div>
          <span class="text-sm text-gray-400">
            {{ $t('balance.multipleInput.availableBalance') }}
            <span
              :class="
                cn({ 'cursor-pointer hover:underline': merchant.payoutAllowed })
              "
              @click="handleAutoComplate(merchant)"
            >
              {{ formatCurrencyAmount(merchant.balance, 'USD') }} USD
            </span>
          </span>
        </div>

        <div class="flex items-center gap-2">
          <FormItem
            :name="[index, 'amount']"
            :rules="getRules(merchant)"
            class="!mb-0"
          >
            <div class="flex items-center gap-2">
              <InputNumber
                v-model:value="merchant.amount"
                :min="0"
                :precision="2"
                :controls="false"
                :placeholder="$t('balance.multipleInput.enterAmount')"
                class="w-[160px]"
                :disabled="!merchant.payoutAllowed"
                @change="handleChange"
              />
              <span class="text-gray-500">USD</span>
            </div>
          </FormItem>
        </div>
      </div>
    </Form>
  </div>
</template>

<style lang="scss">
div.payout-amount.ant-form-item-has-error #multiple-input-border {
  border-color: #ff3860;
}
</style>

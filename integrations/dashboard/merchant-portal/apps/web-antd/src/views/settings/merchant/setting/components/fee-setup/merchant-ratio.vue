<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';

import type { DepositContract } from '#/api/settlement/model';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';
import { cloneDeep, getPopupContainer } from '@vben/utils';

import { Card, DatePicker, Form, FormItem, Input, Modal } from 'ant-design-vue';

import {
  getDepositContractInfo,
  updateDepositContractInfo,
} from '#/api/settlement';

import {
  currencyRules,
  dateRules,
  disabledDate,
  usePathMerchantId,
} from './common';

const merchantId = usePathMerchantId();
const model = ref<DepositContract | null>(null);
async function loadData() {
  const resp = await getDepositContractInfo(merchantId);
  model.value = resp;
}

onMounted(loadData);

const formInstance = ref<FormInstance | null | undefined>(null);

async function handleSubmit() {
  if (!formInstance.value) {
    return;
  }
  await formInstance.value.validate();
  Modal.confirm({
    title: $t('pages.common.tip'),
    content: $t('merchant.fee.submitConfirm'),
    onOk: submitLogic,
    centered: true,
  });
}

async function submitLogic() {
  try {
    if (!model.value) {
      return;
    }
    const data = cloneDeep(model.value);
    const requestData = {
      subjectType: data.subjectType,
      depositRate: data.depositRate,
      totalCeilingDeposit: data.totalCeilingDeposit,
      currency: data.currency,
      effectiveTime: data.effectiveTime,
      merchantId,
    };
    // 更新
    await updateDepositContractInfo(requestData);
    await loadData();
  } catch (error) {
    console.error(error);
  }
}
</script>

<template>
  <Card :title="$t('merchant.fee.ratioAndCap')">
    <template #extra>
      <a-button
        v-access:code="['settlement:depositContract:edit']"
        type="primary"
        @click="handleSubmit"
      >
        {{ $t('merchant.fee.save') }}
      </a-button>
    </template>
    <template v-if="model">
      <Form :model="model" layout="vertical" ref="formInstance">
        <div class="flex items-center gap-4">
          <FormItem
            :label="$t('merchant.fee.depositRatio')"
            class="flex-1"
            name="depositRate"
            :rules="[
              {
                required: true,
                message: '请输入正确的数值: 0 - 1, 最多4位小数',
                pattern: /^0(\.\d{0,3}[1-9]|\.[0-9]{1,4}|\.0{0,3})?$/,
              },
            ]"
          >
            <Input
              v-model:value="model.depositRate"
              :placeholder="$t('ui.formRules.required')"
              allow-clear
            />
          </FormItem>
          <FormItem
            :label="$t('merchant.fee.depositCap', { currency: model.currency })"
            class="flex-1"
            name="totalCeilingDeposit"
            :rules="currencyRules(model.currency)"
          >
            <Input
              class="w-full"
              v-model:value="model.totalCeilingDeposit"
              :placeholder="$t('ui.formRules.required')"
              allow-clear
            >
              <template #addonAfter>
                {{ model.currency }}
              </template>
            </Input>
          </FormItem>
          <FormItem
            :label="$t('merchant.fee.effectiveTime')"
            class="flex-1"
            name="effectiveTime"
            :rules="dateRules"
          >
            <DatePicker
              :disabled-date="disabledDate"
              class="w-full"
              v-model:value="model.effectiveTime"
              format="YYYY-MM-DD"
              value-format="YYYY-MM-DD"
              :get-popup-container="getPopupContainer"
              allow-clear
            />
          </FormItem>
        </div>
      </Form>
    </template>
  </Card>
</template>

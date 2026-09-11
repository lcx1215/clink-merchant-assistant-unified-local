<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { Rule } from 'ant-design-vue/es/form';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import {
  Alert,
  Card,
  Form,
  FormItem,
  Input,
  message,
  Modal,
} from 'ant-design-vue';
import { cloneDeep } from 'lodash-es';

import {
  feeExchangeRateInfo,
  feeExchangeRateUpdate,
} from '#/api/tool/exchange-rate';

import { usePathMerchantId } from './common';

const merchantId = usePathMerchantId();
const model = ref({
  /**
   * 支付场景
   */
  paymentPoint: '',
  /**
   * 支付结算场景
   */
  paymentSettlementPoint: '',
  /**
   * 退款场景
   */
  refundPoint: '',
});

function getSource(key: string) {
  switch (key) {
    case 'paymentPoint': {
      return 'payment';
    }
    case 'paymentSettlementPoint': {
      return 'txnSettlement';
    }
    case 'refundPoint': {
      return 'refundSettlement';
    }
  }
  return undefined;
}

function getInitSource(key: string) {
  switch (key) {
    case 'payment': {
      return 'paymentPoint';
    }
    case 'refundSettlement': {
      return 'refundPoint';
    }
    case 'txnSettlement': {
      return 'paymentSettlementPoint';
    }
  }
  return undefined;
}

const formInstance = ref<FormInstance | null>(null);

async function reload() {
  const resp = await feeExchangeRateInfo(merchantId);
  if (resp && resp.length > 0) {
    resp.forEach((item) => {
      const key = getInitSource(item.source) as
        | keyof typeof model.value
        | undefined;
      if (!key) {
        return;
      }
      model.value[key] = String(item.point);
    });
  }
}
onMounted(reload);

async function handleSubmit() {
  if (!formInstance.value) {
    return;
  }
  await formInstance.value.validate();
  // 是否有一个必填的字段
  const found = Object.entries(model.value).find(([_, v]) => !!v);
  if (!found) {
    message.warning($t('merchant.fee.oneFieldRequired'));
    return;
  }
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
    const list = Object.entries(data).map(([key, value]) => ({
      type: 'merchant',
      source: getSource(key),
      point: value,
      ownerId: merchantId,
    }));
    const requestData = {
      // 只需要非空数据
      configList: list.filter((item) => !!item.point),
    };
    await feeExchangeRateUpdate(requestData);
    await reload();
  } catch (error) {
    console.error(error);
  }
}

const pointRules: Rule[] = [
  {
    required: false,
    pattern: /^(?:[2-9]|[1-9]\d{1,3})$/,
    message: $t('merchant.fee.exchangeRateRequired'),
  },
];
</script>

<template>
  <Card :title="$t('merchant.fee.merchantExchangeRate')">
    <template #extra>
      <a-button type="primary" @click="handleSubmit">
        {{ $t('merchant.fee.save') }}
      </a-button>
    </template>
    <Form ref="formInstance" :model="model" layout="vertical">
      <div class="grid grid-cols-1 gap-4 lg:grid-cols-2 2xl:grid-cols-3">
        <FormItem
          class="flex-1"
          name="paymentPoint"
          :rules="pointRules"
          :label="$t('merchant.fee.markupPoints1')"
        >
          <Input
            :placeholder="$t('ui.formRules.required')"
            v-model:value="model.paymentPoint"
          />
        </FormItem>
        <FormItem
          class="flex-1"
          name="paymentSettlementPoint"
          :rules="pointRules"
          :label="$t('merchant.fee.markupPoints2')"
        >
          <Input
            :placeholder="$t('ui.formRules.required')"
            v-model:value="model.paymentSettlementPoint"
          />
        </FormItem>
        <FormItem
          class="flex-1"
          name="refundPoint"
          :rules="pointRules"
          :label="$t('merchant.fee.markupPoints3')"
        >
          <Input
            :placeholder="$t('ui.formRules.required')"
            v-model:value="model.refundPoint"
          />
        </FormItem>
      </div>
    </Form>
    <Alert
      class="mt-2"
      :message="$t('merchant.fee.markupPointsAlert')"
      show-icon
    />
  </Card>
</template>

<style scoped lang="scss">
:deep(.ant-alert-info) {
  background-color: #e6f4ff;
  border: 1px solid #91caff;
}

:deep(.ant-alert-info .ant-alert-icon) {
  color: #1890ff;
}
</style>

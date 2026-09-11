<script setup lang="ts">
import type { FormInstance } from 'ant-design-vue';
import type { Rule } from 'ant-design-vue/es/form';

import type { MerchantBalanceWithPayout, PayoutFormParams } from './model';

import { computed, ref, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { getPopupContainer } from '@vben/utils';

import { Form, FormItem, RadioGroup, Select, Textarea } from 'ant-design-vue';
import BigDecimal from 'decimal.js';

import { getTenantPayoutBalance, merchantPayout } from '#/api/payout';
import { $t } from '#/locales';

import { emitter } from '../common';
import MultipleInput from './components/multiple-input.vue';
import Settlement from './components/settlement.vue';
import { getSetupBankOptions } from './helper';
import { usePayoutFee } from './hooks/fee';
import { usePayoutLimit } from './hooks/limit';

const emit = defineEmits<{ reload: [] }>();

const bankOptions = ref<any[]>([]);
const currentBankInfo = shallowRef({
  currency: '',
  isCrypto: false,
});
const handleBankAccountChange = (c: any, option: any) => {
  // clear也会触发
  if (!c) {
    currentBankInfo.value = {
      currency: '',
      isCrypto: false,
    };
    return;
  }
  currentBankInfo.value = {
    currency: option.currency,
    isCrypto: option.isCrypto,
  };
  handleCalculateFee();
};

const merchantPayoutInfo = ref<MerchantBalanceWithPayout[]>([]);

const { setupAmountLimit, amountLimit, availableCashAmount, enablePayout } =
  usePayoutLimit();

function handleSubmitDisabled(disabled: boolean) {
  modalApi.setState({ confirmDisabled: disabled });
}
const { fee, feeLoading, handleCalculateFee } = usePayoutFee({
  amountLimitGetter: () => amountLimit.value,
  merchantSettlementIdGetter: () => {
    return model.value.merchantSettlementId;
  },
  totalAmountGetter: () => merchantPayoutInfo.value,
  beforeCalculateFee: () => handleSubmitDisabled(true),
  afterCalculateFee: () => handleSubmitDisabled(false),
});

// TODO: 计算费率 手动触发rule
const payoutAmountRules: Rule[] = [
  {
    validator() {
      let total = new BigDecimal(0);
      for (const item of merchantPayoutInfo.value) {
        total = total.plus(item.amount || 0);
      }
      if (total.lte(0)) {
        return Promise.reject(
          new Error($t('balance.multipleInput.enterPayoutAmount')),
        );
      }
      if (amountLimit.value.min > 0 && total.lt(amountLimit.value.min)) {
        return Promise.reject(
          new Error(
            $t('balance.multipleInput.belowMinAmount', {
              min: amountLimit.value.min,
            }),
          ),
        );
      }
      if (amountLimit.value.max > 0 && total.gt(amountLimit.value.max)) {
        return Promise.reject(
          new Error(
            $t('balance.multipleInput.exceedMaxAmount', {
              max: amountLimit.value.max,
            }),
          ),
        );
      }
      return Promise.resolve();
    },
  },
];

const model = ref<PayoutFormParams>({
  merchantSettlementId: undefined,
  desc: undefined,
  cryptoCurrency: 'USDC',
});

const [BasicModal, modalApi] = useVbenModal({
  title: $t('balance.payouts'),
  fullscreenButton: false,
  onClosed: handleClosed,
  onConfirm: handleSubmit,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    modalApi.modalLoading(true);

    const [bankOptionsTemp, tenantBalance] = await Promise.all([
      getSetupBankOptions(),
      getTenantPayoutBalance('USD'),
    ]);
    // 提现账户信息
    bankOptions.value = bankOptionsTemp;
    // 多商户信息
    merchantPayoutInfo.value = tenantBalance.merchantBalances.map((i) => {
      const temp: MerchantBalanceWithPayout = {
        id: i.merchantId,
        name: i.merchantName,
        balance: i.availableBalance,
        amount: 0,
        payoutAllowed: i.payoutAllowed,
      };
      return temp;
    });
    setupAmountLimit(tenantBalance);

    modalApi.modalLoading(false);
  },
});

const formInstance = ref<FormInstance>();
const multipleInputInstance = ref<InstanceType<typeof MultipleInput>>();

async function handleSubmit() {
  try {
    modalApi.lock(true);

    if (!formInstance.value) {
      console.error('formInstance is undefined');
      return;
    }
    if (!multipleInputInstance.value) {
      console.error('multiple Input Instance is undefined');
      return;
    }
    const [data, subFormData] = await Promise.all([
      formInstance.value.validate(),
      multipleInputInstance.value.validate(),
    ]);
    console.log(data);
    console.log(subFormData);

    // 虚拟货币提现需要去除币种
    if (currentBankInfo.value.isCrypto) {
      // 非虚拟币需要 transferCurrency 字段
      data.transferCurrency = data.cryptoCurrency;
      Reflect.deleteProperty(data, 'cryptoCurrency');
    } else {
      // 银行卡需要去除 currency 字段
      ['currency', 'cryptoCurrency'].forEach((key) => {
        Reflect.deleteProperty(data, key);
      });
    }
    // 子表单数据
    let temp = merchantPayoutInfo.value.map((i) => {
      return {
        merchantId: i.id,
        payoutAmount: i.amount,
      };
    });
    // 过滤0
    temp = temp.filter((i) => i.payoutAmount > 0);
    data.merchantPayoutItems = temp;

    // 支付
    await merchantPayout(data);
    emit('reload');
    emitter.emit('payout');
    modalApi.close();
  } catch (error) {
    console.error(error);
  } finally {
    modalApi.lock(false);
  }
}

async function handleClosed() {
  formInstance.value?.resetFields();
  model.value = {
    merchantSettlementId: undefined,
    desc: undefined,
    cryptoCurrency: 'USDC',
  };
  merchantPayoutInfo.value = [];
  enablePayout.value = false;
  currentBankInfo.value = {
    currency: '',
    isCrypto: false,
  };
}

const total = computed(() => {
  let t = new BigDecimal(0);
  Object.values(merchantPayoutInfo.value).forEach((item) => {
    t = t.plus(item.amount);
  });
  return t.toNumber();
});
</script>

<template>
  <BasicModal class="w-[550px]">
    <Form ref="formInstance" layout="vertical" :model="model">
      <FormItem
        :label="$t('balance.bankAccount')"
        name="merchantSettlementId"
        :rules="[
          { required: true, message: $t('ui.formRules.selectRequired') },
        ]"
      >
        <Select
          v-model:value="model.merchantSettlementId"
          :placeholder="$t('ui.formRules.selectRequired')"
          :options="bankOptions"
          :allow-clear="true"
          :get-popup-container="getPopupContainer"
          @change="handleBankAccountChange"
        />
      </FormItem>

      <FormItem
        v-if="currentBankInfo.isCrypto"
        :label="$t('balance.cryptoType')"
        name="cryptoCurrency"
        :rules="[
          { required: true, message: $t('ui.formRules.selectRequired') },
        ]"
      >
        <RadioGroup
          v-model:value="model.cryptoCurrency"
          :options="[
            { label: 'USDC', value: 'USDC' },
            { label: 'USDT', value: 'USDT' },
          ]"
          button-style="solid"
          option-type="button"
        />
      </FormItem>

      <FormItem
        :label="$t('balance.amount')"
        name="payoutAmount"
        :rules="payoutAmountRules"
        class="payout-amount"
      >
        <MultipleInput
          ref="multipleInputInstance"
          v-model:merchant-balance-list="merchantPayoutInfo"
          @calculate="handleCalculateFee"
        />
      </FormItem>

      <Settlement
        v-if="enablePayout"
        currency="USD"
        :total-amount="total"
        :amount-limit="amountLimit"
        :available-cash-amount="availableCashAmount"
        :fee="fee"
        :fee-loading="feeLoading"
      />

      <FormItem class="mt-4" :label="$t('balance.description')" name="desc">
        <Textarea
          v-model:value="model.desc"
          :rows="4"
          :show-count="true"
          :maxlength="500"
        />
      </FormItem>
    </Form>
  </BasicModal>
</template>

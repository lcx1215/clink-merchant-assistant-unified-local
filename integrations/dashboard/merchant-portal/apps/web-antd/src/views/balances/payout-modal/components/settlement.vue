<script setup lang="ts">
import type { AmountLimit } from '../model';

import { Descriptions, DescriptionsItem, Spin } from 'ant-design-vue';

import { formatCurrencyAmount } from '#/utils/currency';

interface Props {
  /** 可提现余额 */
  availableCashAmount: string;
  fee: number;
  feeLoading?: boolean;
  amountLimit: AmountLimit;
  currency: string;
  /** 本次提现金额 */
  totalAmount: number;
}

defineProps<Props>();
</script>

<template>
  <Descriptions class="mt-2" size="small" :column="1" bordered>
    <DescriptionsItem :label="$t('balance.availableCashBalance')">
      {{ availableCashAmount }}
    </DescriptionsItem>

    <template v-if="amountLimit.enable">
      <DescriptionsItem :label="$t('balance.minPayoutLimit')">
        {{ `${formatCurrencyAmount(amountLimit.min, currency)} ${currency}` }}
      </DescriptionsItem>

      <DescriptionsItem :label="$t('balance.maxPayoutLimit')">
        {{ `${formatCurrencyAmount(amountLimit.max, currency)} ${currency}` }}
      </DescriptionsItem>

      <DescriptionsItem
        :label="$t('balance.multipleInput.currentPayoutAmount')"
      >
        <span v-if="true" class="text-primary font-semibold">
          {{ `${formatCurrencyAmount(totalAmount, currency)} ${currency}` }}
        </span>
        <span v-else>-</span>
      </DescriptionsItem>

      <DescriptionsItem :label="$t('balance.payoutFeeEstimate')">
        <Spin :spinning="feeLoading">
          <span v-if="fee && Number(fee) > 0">
            {{ `${formatCurrencyAmount(Number(fee), currency)} USD` }}
          </span>
          <span v-else> - </span>
        </Spin>
      </DescriptionsItem>
    </template>
  </Descriptions>
  <div v-if="!amountLimit.enable" class="text-red-500">
    {{
      $t('balance.cannotWithdraw', {
        balance: `${formatCurrencyAmount(amountLimit.availableBalance, currency)} USD`,
        min: `${formatCurrencyAmount(amountLimit.min, currency)} USD`,
      })
    }}
  </div>
</template>

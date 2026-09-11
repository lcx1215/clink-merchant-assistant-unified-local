<script setup lang="tsx">
import type { TableColumnType } from 'ant-design-vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Table } from 'ant-design-vue';

import { formatCurrencyAmount } from '#/utils/currency';

export interface MerchantPayoutRecord {
  payoutId: string;
  merchantId: string;
  merchantName: string;
  payoutAmount: number;
  payoutFee: number;
  currency: string;
}

defineOptions({
  name: 'MerchantPayoutInfo',
});

const props = withDefaults(defineProps<Props>(), {
  data: () => [],
});

interface Props {
  data: MerchantPayoutRecord[];
}

const columns: TableColumnType<MerchantPayoutRecord>[] = [
  {
    title: () => $t('balance.payout.merchantId'),
    dataIndex: 'merchantId',
    key: 'merchantId',
    width: 160,
  },
  {
    title: () => $t('balance.payout.merchantName'),
    dataIndex: 'merchantName',
    key: 'merchantName',
    width: 200,
  },
  {
    title: () => $t('balance.amount'),
    dataIndex: 'payoutAmount',
    key: 'payoutAmount',
    width: 140,
    customRender({ record }) {
      const { payoutAmount, currency } = record;
      return (
        <span class={'font-semibold'}>
          {formatCurrencyAmount(payoutAmount, currency)} {currency}
        </span>
      );
    },
  },
  {
    title: () => $t('balance.fees'),
    dataIndex: 'payoutFee',
    key: 'payoutFee',
    width: 120,
    customRender({ record }) {
      const { payoutFee, currency } = record;
      return `${formatCurrencyAmount(payoutFee, currency)} ${currency}`;
    },
  },
];
</script>

<template>
  <div :class="cn('mx-4 my-6', 'rounded-[6px] border border-b-0', 'shadow-md')">
    <Table
      :columns="columns"
      :data-source="props.data"
      :pagination="false"
      :scroll="{ y: 300 }"
      row-key="payoutId"
    />
  </div>
</template>

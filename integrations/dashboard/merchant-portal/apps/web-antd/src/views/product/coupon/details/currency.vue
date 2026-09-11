<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { CurrencyAndAmount } from '../model';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Table } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';

interface Props {
  /**
   * 金额列的标题 在促销码叫做`最低金额`
   */
  amountTitle?: string;
  /**
   * currency 币种
   * amount 币种符号+金额
   */
  dataSource: CurrencyAndAmount[];
}

const props = withDefaults(defineProps<Props>(), {
  amountTitle: $t('product.coupon.discountAmount'),
  dataSource: () => [],
});

const columns: ColumnsType = [
  {
    title: $t('product.coupon.currency'),
    dataIndex: 'currency',
  },
  {
    title: props.amountTitle,
    dataIndex: 'amount',
  },
];
</script>

<template>
  <div :class="cn('flex flex-col')">
    <SectionTitle class="py-3">
      {{ $t('product.promoCode.title') }}
    </SectionTitle>

    <Table
      :data-source="dataSource"
      :columns="columns"
      :pagination="false"
      size="middle"
    />
  </div>
</template>

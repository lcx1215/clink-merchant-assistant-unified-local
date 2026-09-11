<script setup lang="ts">
import type { ColumnType } from 'ant-design-vue/es/table';

import type { PriceDataList } from '#/api/order/model';

import { $t } from '@vben/locales';

import { Card, Image, Spin, Table } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { fallbackImageBase64 } from '#/views/system/oss/data';

defineProps<{
  list: PriceDataList[];
}>();

const columns: ColumnType[] = [
  {
    title: $t('transaction.multiProduct.name'),
    dataIndex: 'name',
  },
  {
    title: $t('transaction.multiProduct.image'),
    dataIndex: 'imageUrl',
    width: 120,
  },
  {
    title: $t('transaction.multiProduct.unitAmount'),
    dataIndex: 'unitAmount',
    customRender: ({ record }) => {
      return `${formatCurrencyAmount(record.unitAmount, record.currency)} ${record.currency}`;
    },
    width: 200,
  },
  {
    title: $t('transaction.multiProduct.quantity'),
    dataIndex: 'quantity',
    width: 100,
  },
];
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.multiProduct.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <Table
        :columns="columns"
        :data-source="list"
        :pagination="false"
        size="small"
      >
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'imageUrl'">
            <Image
              v-if="record.imageUrl"
              :src="record.imageUrl"
              height="50px"
              :fallback="fallbackImageBase64"
            >
              <template #placeholder>
                <div class="flex size-full items-center justify-center">
                  <Spin />
                </div>
              </template>
            </Image>
            <span v-else>-</span>
          </template>
        </template>
      </Table>
    </Card>
  </div>
</template>

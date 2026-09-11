<script setup lang="ts">
import type { ColumnsType } from 'ant-design-vue/es/table';

import type { SubscriptionInfo } from '#/api/subscription/model';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import { Card, Table } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';
import { useCopy } from '#/utils/hooks';

const props = defineProps<{ data: SubscriptionInfo }>();

const columns: ColumnsType = [
  {
    title: $t('subscriptions.pricing.product'),
    dataIndex: 'product',
  },
  {
    title: $t('subscriptions.pricing.priceSnapshot'),
    dataIndex: 'price',
  },
  {
    title: $t('subscriptions.pricing.quantity'),
    dataIndex: 'quantity',
  },
  {
    title: $t('subscriptions.pricing.total'),
    dataIndex: 'totalAmount',
  },
  {
    title: $t('subscriptions.pricing.currentPrice'),
    dataIndex: 'currentPrice',
  },
];

const dataSource = computed(() => {
  // 在这里组装参数
  const record = {
    remoteProductVo: props.data.remoteProductVo,
    remotePriceSnapshotVo: props.data.remotePriceSnapshotVo,
  };
  return [record];
});

const { copyText } = useCopy();
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('subscriptions.pricing.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small">
      <Table
        :data-source="dataSource"
        :columns="columns"
        :pagination="false"
        size="small"
      >
        <template #bodyCell="{ record, column }">
          <template v-if="column.dataIndex === 'product'">
            <div class="flex flex-col font-semibold">
              <span>{{ record.remoteProductVo.name }}</span>
              <span
                class="cursor-pointer underline"
                @click="copyText(record.remoteProductVo.productId)"
              >
                {{ record.remoteProductVo.productId }}
              </span>
            </div>
          </template>
          <template v-if="column.dataIndex === 'price'">
            <div class="flex flex-col">
              <span>
                {{
                  formatCurrencyAmount(
                    record.remotePriceSnapshotVo.unitAmount,
                    record.remotePriceSnapshotVo.currency,
                  )
                }}
                {{ record.remotePriceSnapshotVo.currency }}
              </span>
              <span
                class="cursor-pointer underline"
                @click="copyText(record.remotePriceSnapshotVo.snapshotId)"
              >
                {{ record.remotePriceSnapshotVo.snapshotId }}
              </span>
            </div>
          </template>
          <template v-if="column.dataIndex === 'quantity'">
            {{ record.remotePriceSnapshotVo.quantity }}
          </template>
          <template v-if="column.dataIndex === 'totalAmount'">
            {{
              formatCurrencyAmount(
                record.remotePriceSnapshotVo.unitAmount,
                record.remotePriceSnapshotVo.currency,
              )
            }}
            {{ record.remotePriceSnapshotVo.currency }}
          </template>
          <template v-if="column.dataIndex === 'currentPrice'">
            {{
              formatCurrencyAmount(
                record.remotePriceSnapshotVo.currentPrice,
                record.remotePriceSnapshotVo.currentCurrency,
              )
            }}
            {{ record.remotePriceSnapshotVo.currentCurrency }}
          </template>
        </template>
      </Table>
    </Card>
  </div>
</template>

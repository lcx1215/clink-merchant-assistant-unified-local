<script setup lang="ts">
import type { ExchangeRate } from '#/api/tool/exchange-rate/model';

import { ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';

import { Descriptions, DescriptionsItem } from 'ant-design-vue';

import { renderCurrencyLabel, transformLastUpdateTime } from './data';

const info = ref<ExchangeRate | null>(null);
const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: 'Exchange Rate Info',
  footer: false,
  onClosed() {
    info.value = null;
  },
  onOpened() {
    drawerApi.drawerLoading(true);

    const { record } = drawerApi.getData() as { record: ExchangeRate };
    info.value = record;

    drawerApi.drawerLoading(false);
  },
});
</script>

<template>
  <BasicDrawer>
    <Descriptions size="middle" bordered v-if="info" :column="1">
      <DescriptionsItem label="ID">
        {{ info.exchangeRateId }}
      </DescriptionsItem>
      <DescriptionsItem label="Base Currency">
        {{ renderCurrencyLabel(info.base) }}
      </DescriptionsItem>
      <DescriptionsItem label="Target Currency">
        {{ renderCurrencyLabel(info.target) }}
      </DescriptionsItem>
      <DescriptionsItem label="Rate">
        {{ info.rate }}
      </DescriptionsItem>
      <DescriptionsItem label="Valid From">
        {{ info.startTime }}
      </DescriptionsItem>
      <DescriptionsItem label="Valid To">
        {{ info.endTime }}
      </DescriptionsItem>
      <DescriptionsItem label="Datasource">
        {{ info.source }}
      </DescriptionsItem>
      <DescriptionsItem label="LastUpdate">
        {{ transformLastUpdateTime(info.lastUpdate) }}
      </DescriptionsItem>
      <DescriptionsItem label="CreateBy">
        {{ info.createBy }}
      </DescriptionsItem>
      <DescriptionsItem label="CreateTime">
        {{ info.createTime }}
      </DescriptionsItem>
    </Descriptions>
  </BasicDrawer>
</template>

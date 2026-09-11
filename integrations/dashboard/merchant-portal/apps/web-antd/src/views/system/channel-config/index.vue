<script setup lang="ts">
import { markRaw, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { TabPane, Tabs } from 'ant-design-vue';

import { LinkedPayment } from './components';

const tabList = ref([
  {
    label: $t('settings.merchant.setting.tabs.linkedPaymentServicesPlatforms'),
    value: 'payment',
    component: markRaw(LinkedPayment),
  },
]);
const currentTab = ref('payment');
</script>

<template>
  <Page :auto-content-height="true" content-class="container">
    <Tabs v-model:active-key="currentTab">
      <TabPane v-for="item in tabList" :key="item.value" :tab="item.label">
        <component :is="item.component" />
      </TabPane>
    </Tabs>
  </Page>
</template>

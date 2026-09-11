<script setup lang="ts">
import { markRaw, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { TabPane, Tabs } from 'ant-design-vue';

import TaxSettingsMock from '../system/tax-config/tax-settings-mock.vue';

const tabList = ref([
  {
    label: '税务配置管理',
    value: 'tax',
    component: markRaw(TaxSettingsMock),
  },
]);

const currentTab = ref('tax');
</script>

<template>
  <Page :auto-content-height="true" content-class="container">
    <Tabs v-model:active-key="currentTab">
      <TabPane v-for="item in tabList" :key="item.value" :tab="item.label">
        <component :is="item.component" api-scope="system" />
      </TabPane>
    </Tabs>
  </Page>
</template>

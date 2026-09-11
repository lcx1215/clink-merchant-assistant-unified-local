<script setup lang="ts">
import type { Component } from 'vue';

import { markRaw, ref } from 'vue';

import { Page } from '@vben/common-ui';

import { TabPane, Tabs } from 'ant-design-vue';

import Bank from './bank/index.vue';
import ExchangerateSetting from './exchange-rate-setting/index.vue';
import ExchangeRate from './exchange-rate/index.vue';
import MailTemplate from './mail-template/index.vue';
import SecretKey from './secret-key/index.vue';

interface Tab {
  label: string;
  value: string;
  component: Component;
  hidden?: boolean;
}

const tabList: Array<Tab> = [
  {
    label: '密钥管理',
    value: 'secret-key',
    component: SecretKey,
  },
  {
    label: '汇率数据',
    value: 'exchange-rate',
    component: ExchangeRate,
  },
  {
    label: '汇率管理',
    value: 'exchange-rate-setting',
    component: ExchangerateSetting,
  },
  {
    label: '邮件模板',
    value: 'mail-template',
    component: markRaw(MailTemplate),
  },
  {
    label: '银行管理',
    value: 'bank',
    component: markRaw(Bank),
  },
] as const;

type TabKey = (typeof tabList)[number]['value'];
const currentTab = ref<TabKey>('secret-key');
</script>

<template>
  <Page auto-content-height>
    <Tabs v-model:active-key="currentTab" tab-position="left">
      <TabPane
        v-for="item in tabList.filter((item) => !item.hidden)"
        :key="item.value"
        :tab="item.label"
      >
        <component :is="item.component" />
      </TabPane>
    </Tabs>
  </Page>
</template>

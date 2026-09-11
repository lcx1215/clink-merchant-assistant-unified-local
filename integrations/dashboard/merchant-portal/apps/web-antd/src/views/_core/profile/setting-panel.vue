<script setup lang="ts">
import { $t } from '@vben/locales';

import { Card, TabPane, Tabs } from 'ant-design-vue';

import BaseSetting from './components/base-setting.vue';
import OnlineDevice from './components/online-device.vue';
import SecureSetting from './components/secure-setting.vue';

const settingList = [
  {
    component: BaseSetting,
    key: '1',
    name: $t('profile.basicInfo'),
  },
  {
    component: SecureSetting,
    key: '2',
    name: $t('profile.security'),
  },
  {
    component: OnlineDevice,
    key: '4',
    name: $t('profile.onlineDevice'),
  },
];
</script>

<template>
  <Card size="small" :bordered="false">
    <Tabs class="bg-background rounded-[var(--radius)] px-[16px] lg:flex-1">
      <template v-for="item in settingList" :key="item.key">
        <TabPane :tab="item.name">
          <component :is="item.component" v-bind="$attrs" />
        </TabPane>
      </template>
    </Tabs>
  </Card>
</template>

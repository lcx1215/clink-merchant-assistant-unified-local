<script setup lang="ts">
import { computed, markRaw, ref } from 'vue';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { TabPane, Tabs } from 'ant-design-vue';

import bankReview from './bank-review.vue';
import payout from './payout.vue';

const tabList = ref([
  {
    label: $t('balance.payout.title'),
    value: 'withdrawal',
    components: markRaw(payout),
    auth: ['balance:payout:adminList'],
  },
  {
    label: $t('balance.bank.title'),
    value: 'bank',
    components: markRaw(bankReview),
    auth: ['portal:bank_account:adminList'],
  },
]);

const { hasAccessByCodes } = useAccess();
const authTabList = computed(() => {
  return tabList.value.filter((item) => {
    // 不需要权限
    if (!item.auth) {
      return true;
    }
    return hasAccessByCodes(item.auth);
  });
});

const activeTab = ref('withdrawal');
</script>

<template>
  <Page :auto-content-height="true">
    <Tabs v-model:active-key="activeTab">
      <TabPane v-for="item in authTabList" :key="item.value" :tab="item.label">
        <component :is="item.components" />
      </TabPane>
    </Tabs>
  </Page>
</template>

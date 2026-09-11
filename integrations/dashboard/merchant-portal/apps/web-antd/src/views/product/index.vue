<script setup lang="ts">
import type { Component } from 'vue';

import { markRaw, onActivated, onMounted, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { TabPane, Tabs } from 'ant-design-vue';

import CouponPage from './coupon/main.vue';
import ProductPage from './product.vue';
import ReviewPage from './review/index.vue';

interface TabItem {
  key: string;
  tab: string;
  component: Component;
  auth?: string[];
}

const tabList: TabItem[] = [
  {
    key: 'product',
    tab: $t('product.title'),
    component: markRaw(ProductPage),
    auth: ['portal:product:lista'],
  },
  {
    key: 'coupon',
    tab: $t('product.coupon.title'),
    component: markRaw(CouponPage),
    auth: ['promo:coupon:page'],
  },
  {
    key: 'review',
    tab: $t('product.review.title'),
    component: markRaw(ReviewPage),
    auth: ['product:price:audit'],
  },
];

const currentTab = ref('product');

function syncTabFromState() {
  const tab = window.history.state?.tab;
  if (!tab) {
    return;
  }
  if (tabList.some((item) => item.key === tab)) {
    currentTab.value = tab;
    return;
  }
  console.warn(`不存在的路由 tab: ${tab}`);
}

onMounted(syncTabFromState);
onActivated(syncTabFromState);
</script>

<template>
  <Page class="product-page">
    <Tabs v-model:active-key="currentTab">
      <TabPane v-for="item in tabList" :key="item.key" :tab="item.tab">
        <component :is="item.component" />
      </TabPane>
    </Tabs>
  </Page>
</template>

<style scoped>
.product-page :deep(.ant-tabs-nav) {
  padding: 0 16px;
  padding-bottom: 8px;
  margin-bottom: 16px;
  background-color: white;
}
</style>

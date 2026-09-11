<script setup lang="ts">
import type { CustomerInfo } from '#/api/customer/model';

import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';

import { UserOutlined } from '@ant-design/icons-vue';
import { Card, Modal, Space } from 'ant-design-vue';

import { customerDelete, customerInfo } from '#/api/customer';
import { MetadataDisplay } from '#/components/common';
import { StripeTag } from '#/components/migration';

import customerDrawer from './customer-drawer.vue';
import {
  CustomerSkeleton,
  PaymentMethods,
  PaymentPanel,
  RightPanel,
  SubscribePanel,
} from './details-components';
import { customerEvent } from './event.js';

const route = useRoute();
const customerId = route.params.id as string;

const { setTabTitle } = useTabs();
const info = ref<CustomerInfo>();
const loading = ref(true);
async function loadInfo() {
  loading.value = true;
  const resp = await customerInfo(customerId);
  setTabTitle(`${$t(`customer.title`)}: ${resp.name}`);
  // 我不明白为啥后端非得搞个null回来
  if (!resp.billingAddressJson) {
    resp.billingAddressJson = {} as any;
  }
  info.value = resp;
  loading.value = false;
}
onMounted(loadInfo);

const [CustomerDrawer, customerDrawerApi] = useVbenDrawer({
  connectedComponent: customerDrawer,
});

function handleEdit() {
  customerDrawerApi.setData({ id: customerId });
  customerDrawerApi.open();
}

function handleDelete() {
  Modal.confirm({
    title: $t('customer.confirmDeleteCustomer'),
    centered: true,
    okButtonProps: { danger: true },
    onOk: async () => {
      await customerDelete(customerId);
      await backToCustomerPage();
      customerEvent.emit('query');
    },
  });
}

const router = useRouter();
const { closeCurrentTab } = useTabs();
async function backToCustomerPage() {
  await closeCurrentTab();
  router.push('/customers');
}
</script>

<template>
  <div>
    <div
      v-if="info"
      id="customer-details"
      class="container relative my-8 flex flex-col"
    >
      <Card size="small">
        <div class="flex items-center justify-between">
          <div class="flex flex-col">
            <span class="text-lg font-semibold">
              <UserOutlined /> {{ info.name }}
              <StripeTag v-if="info.mirroring" />
            </span>
            <span class="text-[#596171]">
              {{ info.email }}
            </span>
          </div>
          <Space v-if="!info.mirroring">
            <a-button
              v-access:code="['wallet:customer:edit']"
              @click="handleEdit"
            >
              {{ $t('pages.common.edit') }}
            </a-button>
            <a-button
              v-access:code="['wallet:customer:remove']"
              danger
              @click="handleDelete"
            >
              {{ $t('pages.common.delete') }}
            </a-button>
          </Space>
        </div>
      </Card>

      <div class="mt-8 flex gap-10">
        <div class="flex flex-1 flex-col gap-6">
          <PaymentPanel :customer-id="info.customerId" />
          <PaymentMethods :list="info.paymentInstrumentList" />
          <SubscribePanel :customer-id="info.customerId" />
        </div>
        <div class="flex w-[300px] flex-col gap-6">
          <RightPanel :info="info" />
          <MetadataDisplay :metadata="info.metadata" />
        </div>
      </div>
      <CustomerDrawer @reload="loadInfo" />
    </div>
    <CustomerSkeleton v-if="loading" class="container mt-8 flex flex-col" />
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-table-row) {
  &:hover {
    cursor: pointer;
  }
}
</style>

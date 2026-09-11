<script setup lang="ts">
import {
  computed,
  h,
  markRaw,
  onActivated,
  onMounted,
  onUnmounted,
  ref,
  watch,
} from 'vue';
import { useRoute } from 'vue-router';

import { useAccess } from '@vben/access';
import { Page, useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { DollarCircleOutlined, SettingOutlined } from '@ant-design/icons-vue';
import { message, Space, TabPane, Tabs } from 'ant-design-vue';
import { storeToRefs } from 'pinia';

import { useBalanceAccessGateStore } from '#/store/balance-access-gate';
import { useMerchantStore } from '#/store/merchant';

import { Activity } from './activity';
import { ChannelBills } from './channel-bills';
import bankAccountModal from './components/bank-account-modal.vue';
import { emitter } from './emitter';
import { MonthlyBills } from './monthly-bills';
import { Overview } from './overview';
import { PayoutModal as PayoutModalComp } from './payout-modal';
import { Payouts } from './payouts';

const tabList = [
  {
    key: 'overview',
    tab: $t('balance.overview'),
    component: markRaw(Overview),
  },
  {
    key: 'activity',
    tab: $t('balance.allActivities'),
    component: markRaw(Activity),
    auth: ['settlement:activity:list'],
  },
  {
    key: 'payouts',
    tab: $t('balance.payouts'),
    component: markRaw(Payouts),
    auth: ['balance:payout:list'],
  },
  {
    key: 'channel-bills',
    tab: $t('balance.channelBills.tab'),
    component: markRaw(ChannelBills),
    auth: ['platform:pspbill:list'],
  },
  {
    key: 'monthly-bills',
    tab: $t('balance.monthlyBills.tab'),
    component: markRaw(MonthlyBills),
    auth: ['settlement:billingManagementInvoice:list'],
  },
];
// 取路由参数
const route = useRoute();
const routeTab = route.query.tab as string;

const currentTab = ref('overview');

const [PayoutModal, modalApi] = useVbenModal({
  connectedComponent: PayoutModalComp,
});

const { hasAccessByCodes } = useAccess();

const authTabList = computed(() =>
  tabList.filter((item) => !item.auth || hasAccessByCodes(item.auth)),
);

// 默认 / 路由指定 tab：授权列表变化时重新校验，routeTab 只应用一次（不覆盖用户后续手动切换）
let routeTabApplied = false;
watch(
  authTabList,
  (list) => {
    const keys = new Set(list.map((item) => item.key));
    if (!routeTabApplied && routeTab && keys.has(routeTab)) {
      currentTab.value = routeTab;
      routeTabApplied = true;
      return;
    }
    // 当前选中项已不在授权列表时，回落到第一个 Tab
    if (!keys.has(currentTab.value)) {
      currentTab.value = list.length > 0 ? list[0]!.key : '1';
    }
  },
  { immediate: true },
);

onMounted(() => {
  emitter.on('toPayout', () => {
    currentTab.value = 'payouts';
  });
});

onUnmounted(() => {
  emitter.off('toPayout');
});

const [BankAccountModal, bankAccountModalApi] = useVbenModal({
  connectedComponent: bankAccountModal,
});

const accessGate = useBalanceAccessGateStore();
const { canPayout, copy, ready } = storeToRefs(accessGate);
// currentMechantId 由 layout 的 initSelected 异步填充，可能晚于本次挂载：
// immediate 覆盖「已就绪」场景，watch 覆盖「硬刷新直达时 id 后到」场景，两者都触发 load
const { currentMechantId } = storeToRefs(useMerchantStore());
watch(currentMechantId, () => accessGate.load(), { immediate: true });

onActivated(() => {
  void accessGate.load();
});

function handlePayoutClick() {
  if (canPayout.value) {
    modalApi.open();
    return;
  }
  message.warning($t(copy.value.titleKey));
}
</script>

<template>
  <Page class="flex flex-col">
    <Tabs v-model:active-key="currentTab" class="balance-tabs">
      <template #rightExtra>
        <Space>
          <a-button
            :icon="h(DollarCircleOutlined)"
            :loading="!ready"
            type="primary"
            v-if="hasAccessByCodes(['balance:payout:add'])"
            @click="handlePayoutClick"
          >
            {{ $t('balance.payoutFounds') }}
          </a-button>

          <a-button
            :icon="h(SettingOutlined)"
            @click="bankAccountModalApi.open()"
          >
            {{ $t('balance.bankAccountManagement') }}
          </a-button>
        </Space>
      </template>

      <TabPane v-for="item in authTabList" :key="item.key" :tab="item.tab">
        <component :is="item.component" />
      </TabPane>
    </Tabs>

    <PayoutModal />
    <BankAccountModal />
  </Page>
</template>

<style scoped>
.balance-tabs :deep(.ant-tabs-nav) {
  padding: 0 16px;
  padding-bottom: 8px;
  margin-bottom: 16px;
  background-color: white;
}
</style>

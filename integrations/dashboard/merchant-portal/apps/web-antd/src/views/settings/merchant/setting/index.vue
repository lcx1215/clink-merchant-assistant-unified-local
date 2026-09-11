<script setup lang="ts">
import { h, markRaw, onMounted, reactive, ref, watch } from 'vue';
import { useRoute } from 'vue-router';

import { useAccess } from '@vben/access';
import { Page, useVbenDrawer } from '@vben/common-ui';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';

import { PlusCircleOutlined } from '@ant-design/icons-vue';
import { Space, TabPane, Tabs } from 'ant-design-vue';

import { merchantInfo } from '#/api/portal/merchant';
import { currentTenantAndMerchant } from '#/api/portal/merchant-auth';
import { getShopifyIntegrationEnabled } from '#/api/portal/shopify-integration';
import { router } from '#/router';
import { useMerchantStore } from '#/store/merchant';

import merchantDrawer from '../../merchant/merchant-drawer.vue';
import {
  AccountDetails,
  CustomerPortal,
  FeeSetup,
  InvoiceAndPayment,
  LinkedPayment,
  MerchantMail,
  TaxConfig,
  ShopifyIntegration,
  ThemeSetting,
} from './components';

// 当前商户ID
const route = useRoute();
const merchantId = route.params.id as string;

// 是否在平台设置下 通过路径判断
const isPlatform = route.path.startsWith('/platform');

// platform可以看到更多的菜单
// if (route.path.startsWith('/platform')) {

// }

const tabList = reactive([
  {
    label: $t('settings.merchant.setting.tabs.accountDetails'),
    value: 'account',
    component: markRaw(AccountDetails),
    auth: ['portal:merchant:query'],
  },
  // {
  //   label: $t('settings.merchant.setting.tabs.bankAccountsAndCurrencies'),
  //   value: 'bank',
  //   component: markRaw(BankAccount),
  //   auth: ['portal:bank_account:list'],
  // },
  {
    label: $t('settings.merchant.setting.tabs.linkedPaymentServicesPlatforms'),
    value: 'payment',
    component: markRaw(LinkedPayment),
    auth: ['portal:channel_config:list'],
  },
  {
    label: 'Invoices and Payments',
    value: 'invoice',
    component: markRaw(InvoiceAndPayment),
    auth: ['portal:payment_method:list'],
  },
  {
    label: $t('settings.merchant.setting.portal.title'),
    value: 'customerPortal',
    component: markRaw(CustomerPortal),
    auth: ['portal:customer_portal:query'],
  },
  {
    label: $t('merchant.mail.title'),
    value: 'mail',
    component: markRaw(MerchantMail),
    auth: ['platform:mail_notification:query'],
  },
  {
    label: $t('settings.merchant.setting.tabs.themeSetting'),
    value: 'theme',
    component: markRaw(ThemeSetting),
    auth: ['portal:merchant:query'],
  },
]);
// 添加专用菜单
if (isPlatform) {
  tabList.push({
    label: 'Fee Setup',
    value: 'fee',
    component: markRaw(FeeSetup),
    // 手续费列表权限
    auth: ['settlement:feeContract:list'],
  });
}

tabList.push({
  label: 'Tax Configuration',
  value: 'taxConfig',
  component: markRaw(TaxConfig),
  auth: ['system:tax_config:index'],
});

tabList.push({
  label: 'Shopify',
  value: 'shopify',
  component: markRaw(ShopifyIntegration),
  auth: ['portal:shopify:manage'],
});

const tab = route.query.tab as string;
const currentTab = ref(tab || 'account');

const merchantName = ref('Merchant Name');
const merchantLogoUrl = ref('');
const shopifyIntegrationEnabled = ref(false);

async function loadShopifyIntegrationEnabled() {
  shopifyIntegrationEnabled.value = await getShopifyIntegrationEnabled(
    isPlatform ? merchantId : undefined,
  ).catch(() => false);
}

const { setTabTitle } = useTabs();
onMounted(async () => {
  const [resp] = await Promise.all([
    merchantInfo(merchantId),
    loadShopifyIntegrationEnabled(),
  ]);

  if (route.fullPath.includes(`/merchant/${merchantId}`)) {
    setTabTitle(
      `${$t('settings.merchant.setting.title')}: ${resp.merchantName}`,
    );
  }

  merchantName.value = resp.merchantName;
  merchantLogoUrl.value = resp.logoUrl || '';
});

// const router = useRouter();
// function handleToMerchant() {
//   router.push('/settings/merchant');
// }

const { hasAccessByCodes } = useAccess();

const [MerchantDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: merchantDrawer,
});

function handleAdd() {
  drawerApi.setData({});
  drawerApi.open();
}

const merchantStore = useMerchantStore();
async function afterAdd() {
  // 刷新商户列表
  const resp = await currentTenantAndMerchant();
  merchantStore.setMerchantList(resp.merchantList);
}

watch(
  () => merchantStore.currentMechantId,
  (currentMechantId) => {
    if (!currentMechantId) {
      return;
    }
    /**
     * 当前路径的商户ID 与 当前选中的商户ID 不一致 则跳转
     */
    if (merchantId !== currentMechantId) {
      console.log(
        `当前路径的商户ID 与 当前选中的商户ID 不一致 则跳转 ${merchantId} !== ${currentMechantId}`,
      );
      router.replace(`/settings/merchant`);
    }
  },
);
</script>

<template>
  <Page
    :auto-content-height="true"
    content-class="container"
    class="merchant-setting-tabs"
  >
    <Tabs v-model:active-key="currentTab">
      <template v-for="item in tabList" :key="item.value">
        <TabPane
          v-if="hasAccessByCodes(item.auth) && (item.value !== 'shopify' || shopifyIntegrationEnabled)"
          :tab="item.label"
          :key="item.value"
        >
          <component
            v-bind="{ merchantId, merchantName, merchantLogoUrl }"
            :is="item.component"
          />
        </TabPane>
      </template>

      <template #rightExtra>
        <Space>
          <a-button
            type="primary"
            :icon="h(PlusCircleOutlined)"
            v-access:code="['portal:merchant:add']"
            @click="handleAdd"
          >
            {{ $t('settings.merchant.setting.addMerchantId') }}
          </a-button>
        </Space>
      </template>
    </Tabs>

    <MerchantDrawer @reload="afterAdd" />
  </Page>
</template>

<style scoped>
.merchant-setting-tabs :deep(.ant-tabs-nav) {
  padding: 0 16px;
  padding-bottom: 8px;
  margin-bottom: 16px;
  background-color: white;
  border-radius: 6px;
}
</style>

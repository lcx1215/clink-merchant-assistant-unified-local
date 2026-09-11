<script setup lang="ts">
import type { ShopifyBindingStatus } from '#/api/portal/shopify-integration';

import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { openWindow } from '@vben/utils';

import { $t } from '#/locales';

import {
  buildShopifyAuthorizeUrl,
  getShopifyBindingStatus,
  getShopifyConnectSession,
} from '#/api/portal/shopify-integration';

import {
  Avatar,
  Button,
  Form,
  FormItem,
  Input,
  message,
  Space,
  Spin,
  Tag,
} from 'ant-design-vue';

import { ShopOutlined } from '@ant-design/icons-vue';

const props = defineProps<{
  merchantId: string;
  merchantName?: string;
  merchantLogoUrl?: string;
}>();

const route = useRoute();
const loading = ref(false);
const connecting = ref(false);
const refreshing = ref(false);
const shop = ref('');
const sessionShop = ref('');
const binding = ref<ShopifyBindingStatus | null>(null);
const shopTouched = ref(false);

const normalizedShop = computed(() => {
  const value = shop.value
    .trim()
    .replace(/^https?:\/\//, '')
    .split('/')[0]
    ?.toLowerCase();
  if (!value) {
    return '';
  }
  return value.includes('.') ? value : `${value}.myshopify.com`;
});

const shopValidationMessage = computed(() => {
  if (!shopTouched.value || !normalizedShop.value) {
    return '';
  }
  return isValidShopDomain(normalizedShop.value) ? '' : $t('merchant.shopify.shopInvalid');
});

const connectedBinding = computed(() =>
  binding.value?.status === 'connected' ? binding.value : undefined,
);

const merchantDisplayName = computed(
  () => props.merchantName || $t('merchant.shopify.clinkMerchant'),
);

const merchantInitial = computed(() => merchantDisplayName.value.trim().charAt(0).toUpperCase() || 'C');

const shopifyAdminAppUrl = computed(() => {
  const domain = connectedBinding.value?.shop || normalizedShop.value;
  const store = domain.replace('.myshopify.com', '');
  return store ? `https://admin.shopify.com/store/${store}` : '';
});

const shopInputDisabled = computed(() => Boolean(sessionShop.value || connectedBinding.value));
const requestMerchantId = computed(() =>
  route.name === 'PlatformMerchantSetting' ? props.merchantId : undefined,
);

async function loadShopFromBackendSession() {
  const session = route.query.session as string | undefined;
  if (session) {
    try {
      const resp = await getShopifyConnectSession(session, requestMerchantId.value);
      sessionShop.value = resp.shop;
      shop.value = resp.shop;
    } catch (error) {
      showError(getErrorMessage(error, $t('merchant.shopify.sessionLoadFailed')));
    }
  }
}

async function loadStatus() {
  if (!props.merchantId) {
    return;
  }
  try {
    binding.value = await getShopifyBindingStatus({
      merchantId: requestMerchantId.value,
      shop: normalizedShop.value || undefined,
    });
    if (binding.value) {
      shop.value = binding.value.shop;
    }
  } catch (error) {
    showError(getErrorMessage(error, $t('merchant.shopify.statusLoadFailed')));
  }
}

async function init() {
  loading.value = true;
  try {
    await loadShopFromBackendSession();
    await loadStatus();
  } finally {
    loading.value = false;
  }
}

async function connectShopify() {
  shopTouched.value = true;
  if (!normalizedShop.value) {
    showError($t('merchant.shopify.shopRequired'));
    return;
  }
  if (!isValidShopDomain(normalizedShop.value)) {
    showError($t('merchant.shopify.shopInvalid'));
    return;
  }
  connecting.value = true;
  try {
    const resp = await buildShopifyAuthorizeUrl({
      merchantId: requestMerchantId.value,
      shop: normalizedShop.value,
      returnUrl: `${window.location.origin}${route.fullPath}`,
    });
    if (resp.message || !resp.authorizeUrl) {
      showError(resp.message || $t('merchant.shopify.authorizeFailed'));
      return;
    }
    openWindow(resp.authorizeUrl, { target: '_blank' });
  } catch (error) {
    showError(getErrorMessage(error, $t('merchant.shopify.authorizeFailed')));
  } finally {
    connecting.value = false;
  }
}

async function refreshStatus() {
  refreshing.value = true;
  try {
    await loadStatus();
  } finally {
    refreshing.value = false;
  }
}

function handleShopBlur() {
  shopTouched.value = true;
  if (
    !shopInputDisabled.value &&
    (!normalizedShop.value || isValidShopDomain(normalizedShop.value))
  ) {
    loadStatus();
  }
}

function isValidShopDomain(value: string) {
  return /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(value);
}

function showError(content: string) {
  message.error(content);
}

function getErrorMessage(error: unknown, fallback: string) {
  if (isRecord(error)) {
    const responseData = isRecord(error.response) && isRecord(error.response.data)
      ? error.response.data
      : undefined;
    const message = pickMessage(responseData) || pickMessage(error);
    if (message) {
      return translateShopifyError(message);
    }
  }
  if (error instanceof Error && error.message) {
    return translateShopifyError(error.message);
  }
  return fallback;
}

function translateShopifyError(message: string) {
  const errorMap: Record<string, string> = {
    'This Shopify store has already been connected to a merchant.':
      'merchant.shopify.shopAlreadyBound',
    'This merchant has already been connected to a Shopify store.':
      'merchant.shopify.merchantAlreadyBound',
  };
  const key = errorMap[message];
  return key ? $t(key) : message;
}

function pickMessage(value?: Record<string, unknown>) {
  const message = value?.msg || value?.message;
  return typeof message === 'string' && message ? message : '';
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

onMounted(init);
</script>

<template>
  <Spin :spinning="loading">
    <div class="space-y-4">
      <div class="connect-grid">
        <section class="connect-panel merchant-panel">
          <div class="panel-header">
            <Avatar
              class="merchant-avatar"
              :size="48"
              :src="props.merchantLogoUrl || undefined"
            >
              {{ props.merchantLogoUrl ? '' : merchantInitial }}
            </Avatar>
            <div class="min-w-0">
              <div class="panel-title">
                {{ merchantDisplayName }}
              </div>
            </div>
          </div>

          <div class="info-list">
            <div class="info-row">
              <span>{{ $t('merchant.shopify.merchantId') }}</span>
              <strong>{{ props.merchantId }}</strong>
            </div>
            <div class="info-row">
              <span>{{ $t('merchant.shopify.connection') }}</span>
              <Tag v-if="connectedBinding" color="success">
                {{ $t('merchant.shopify.connected') }}
              </Tag>
              <Tag v-else color="default">
                {{ $t('merchant.shopify.notConnected') }}
              </Tag>
            </div>
          </div>
        </section>

        <section class="connect-panel shopify-panel">
          <div class="panel-header">
            <Avatar class="shopify-avatar" :size="48" shape="square">
              <ShopOutlined />
            </Avatar>
            <div class="min-w-0">
              <div class="panel-title">
                {{ $t('merchant.shopify.storeTitle') }}
              </div>
              <div class="panel-subtitle">
                {{ normalizedShop || $t('merchant.shopify.storeSubtitle') }}
              </div>
            </div>
          </div>

          <Form layout="vertical" class="shopify-form">
            <FormItem
              :help="shopValidationMessage"
              :label="$t('merchant.shopify.shopDomain')"
              :required="!connectedBinding"
              :validate-status="shopValidationMessage ? 'error' : undefined"
            >
              <Input
                v-model:value="shop"
                :disabled="shopInputDisabled"
                @blur="handleShopBlur"
              />
            </FormItem>

            <Space>
              <Button
                v-if="!connectedBinding"
                type="primary"
                :loading="connecting"
                @click="connectShopify"
              >
                {{ $t('merchant.shopify.connectShopify') }}
              </Button>
              <Button :loading="refreshing" @click="refreshStatus">
                {{ $t('merchant.shopify.refresh') }}
              </Button>
              <Button
                v-if="connectedBinding && shopifyAdminAppUrl"
                :href="shopifyAdminAppUrl"
                target="_blank"
              >
                {{ $t('merchant.shopify.goShopify') }}
              </Button>
            </Space>
          </Form>

        </section>
      </div>
    </div>
  </Spin>
</template>

<style scoped>
.connect-grid {
  display: grid;
  grid-template-columns: minmax(280px, 0.9fr) minmax(420px, 1.4fr);
  gap: 16px;
}

.connect-panel {
  min-width: 0;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  padding: 18px;
  background: #ffffff;
}

.panel-header {
  display: flex;
  align-items: center;
  gap: 12px;
}

.merchant-avatar {
  flex: 0 0 auto;
  background: linear-gradient(135deg, #ff7a45, #eb2f96);
  font-weight: 700;
}

.shopify-avatar {
  flex: 0 0 auto;
  background: #e6f4ea;
  color: #108043;
}

.panel-title {
  overflow: hidden;
  color: #1f2937;
  font-size: 16px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.panel-subtitle {
  overflow: hidden;
  margin-top: 2px;
  color: #6b7280;
  font-size: 13px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.info-list {
  display: grid;
  gap: 12px;
  margin-top: 22px;
}

.info-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 32px;
  color: #6b7280;
  font-size: 13px;
}

.info-row strong {
  min-width: 0;
  overflow-wrap: anywhere;
  color: #374151;
  font-weight: 500;
  text-align: right;
}

.shopify-form {
  margin-top: 22px;
}

@media (max-width: 960px) {
  .connect-grid {
    grid-template-columns: 1fr;
  }
}
</style>

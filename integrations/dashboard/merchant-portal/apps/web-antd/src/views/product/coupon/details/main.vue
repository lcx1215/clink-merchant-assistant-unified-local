<script setup lang="ts">
import type { CurrencyAndAmount } from '../model';

import type { CouponInfo } from '#/api/product/coupon/model';

import { computed, nextTick, onMounted, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { useVbenModal } from '@vben/common-ui';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Card, Modal, Space } from 'ant-design-vue';
import dayjs from 'dayjs';

import { couponDelete, couponInfo } from '#/api/product/coupon';
import { StripeTag } from '#/components/migration';
import { formatCurrencyAmount } from '#/utils/currency';

import {
  CouponInfoSection,
  CouponSkeleton,
  CurrencySection,
  ProductOrPriceSection,
  PromoCodeSection,
} from '.';
import { couponEvent } from '../event';
import renameModal from './rename-modal.vue';

const router = useRouter();

async function toCoupon() {
  await router.push({ path: '/products', state: { tab: 'coupon' } });
}

const route = useRoute();
const couponId = route.params.id as string;

const [CouponRenameModal, renameModalApi] = useVbenModal({
  connectedComponent: renameModal,
});
function handleOpenRenameModal() {
  renameModalApi.setData({ id: couponId }).open();
}

function handleDelete() {
  Modal.confirm({
    title: $t('product.coupon.delete.title'),
    content: $t('product.coupon.delete.confirmTip'),
    onOk: async () => {
      await couponDelete(couponId);
      await closeCurrentTab();
      await toCoupon();
      await nextTick();
      couponEvent.emit('query');
    },
  });
}

const currencyAmountList = shallowRef<CurrencyAndAmount[]>([]);
const info = ref<CouponInfo | null>(null);

const priceOrProductMode = ref<'price' | 'product' | null>(null);
const currentProductOrPriceIds = ref<string[]>([]);

const { setTabTitle, closeCurrentTab } = useTabs();
async function loadData() {
  const resp = await couponInfo(couponId);
  setTabTitle(`${$t('product.coupon.title')}: ${resp.couponName}`);
  info.value = resp;
  // 价格
  if (resp.applicablePrices && Object.keys(resp.applicablePrices).length > 0) {
    priceOrProductMode.value = 'price';
    currentProductOrPriceIds.value = Object.values(
      resp.applicablePrices,
    ).flat();
  }
  // 产品
  if (resp.applicableProducts && resp.applicableProducts.length > 0) {
    priceOrProductMode.value = 'product';
    currentProductOrPriceIds.value = resp.applicableProducts;
  }

  // 多币种
  if (resp.fixedAmounts && Object.keys(resp.fixedAmounts).length > 0) {
    currencyAmountList.value = Object.entries(resp.fixedAmounts).map(
      ([k, v]) => {
        const obj: CurrencyAndAmount = {
          currency: k,
          amount: formatCurrencyAmount(v, k),
        };
        return obj;
      },
    );
  }
}
onMounted(loadData);

const usage = computed(() => {
  if (!info.value) {
    return '-';
  }
  const { maxRedemptionCount, redeemedCount } = info.value;
  if (!maxRedemptionCount) {
    return $t('product.coupon.exchangeCount', { count: redeemedCount });
  }
  return $t('product.coupon.exchangeCount2', {
    count: redeemedCount,
    maxCount: maxRedemptionCount,
  });
});

const expiration = computed(() => {
  if (!info.value) {
    return null;
  }
  if (!info.value.validPeriodEnd) {
    return null;
  }
  return dayjs(info.value.validPeriodEnd).format('YYYY-MM-DD HH:mm:ss');
});

const { hasAccessByCodes } = useAccess();
</script>

<template>
  <div>
    <div
      v-if="info"
      class="container relative mb-[120px] box-border flex flex-col"
    >
      <Card size="small" class="mt-6" :bordered="false">
        <div
          :class="
            cn('flex items-center justify-between gap-5', 'border-b pb-4')
          "
        >
          <span :class="cn('text-[24px] font-semibold text-[#1A1B25]')">
            {{ info.couponName }}
          </span>
          <StripeTag v-if="info.mirroring" />

          <Space v-if="!info.mirroring">
            <a-button
              v-access:code="['promo:coupon:rename']"
              @click="handleOpenRenameModal"
            >
              {{ $t('product.coupon.rename.title') }}
            </a-button>
            <a-button
              v-access:code="['promo:coupon:remove']"
              danger
              @click="handleDelete"
            >
              {{ $t('product.coupon.delete.title') }}
            </a-button>
          </Space>
        </div>

        <div :class="cn('flex pt-4')">
          <div :class="cn('flex flex-col gap-1')">
            <span class="text-[14px] text-[#687385]">
              {{ $t('product.coupon.terms') }}
            </span>
            <span class="text-[14px] text-[#414552]">
              {{ info.terms }}
            </span>
          </div>

          <!-- 中间的分割线 -->
          <div :class="cn('mx-5 my-[4px] w-[1px] bg-[#e5e5e5]')"></div>

          <div :class="cn('flex flex-col gap-1')">
            <span class="text-[14px] text-[#687385]">
              {{ $t('product.coupon.usage') }}
            </span>
            <span class="text-[14px] text-[#414552]">
              {{ usage }}
            </span>
          </div>

          <!-- 这个字段不一定显示 -->
          <template v-if="expiration">
            <!-- 中间的分割线 -->
            <div :class="cn('mx-5 my-[4px] w-[1px] bg-[#e5e5e5]')"></div>

            <div :class="cn('flex flex-col gap-1')">
              <span class="text-[14px] text-[#687385]">
                {{ $t('product.coupon.expiresOn') }}
              </span>
              <span class="text-[14px] text-[#414552]">
                {{ expiration }}
              </span>
            </div>
          </template>
        </div>
      </Card>

      <div :class="cn('flex flex-col gap-4', 'mt-5')">
        <!-- 详情 -->
        <CouponInfoSection :info="info" />

        <!-- 适用产品/价格 -->
        <ProductOrPriceSection
          v-if="priceOrProductMode !== null"
          :current="currentProductOrPriceIds"
          :type="priceOrProductMode"
        />

        <!-- 促销码 -->
        <PromoCodeSection
          v-if="hasAccessByCodes(['promo:code:list'])"
          :coupon-id="info.couponId"
          :currency-amount-list="currencyAmountList"
          :add-disabled="!info.valid || info.mirroring"
        />

        <!-- 币种 -->
        <CurrencySection
          v-if="currencyAmountList.length > 0"
          :data-source="currencyAmountList"
        />
      </div>
    </div>
    <CouponSkeleton v-else />
    <CouponRenameModal @reload="loadData" />
  </div>
</template>

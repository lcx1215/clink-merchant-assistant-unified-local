<script setup lang="ts">
import type { CurrencyAndAmount } from '../model';

import type { PromoCodeInfo } from '#/api/product/promo-code/model';

import { computed, onMounted, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined, TagOutlined } from '@ant-design/icons-vue';
import { Card } from 'ant-design-vue';
import dayjs from 'dayjs';

import { promoCodeInfo } from '#/api/product/promo-code';
import { formatCurrencyAmount } from '#/utils/currency';
import { useCopy } from '#/utils/hooks';

import { PromoCodeInfoSection } from '.';
import { CouponSkeleton, CurrencySection } from '../details';

const route = useRoute();
const id = route.params.id as string;
console.log(id);

const { copyText } = useCopy();

const router = useRouter();
function toCouponPage() {
  if (!info.value) {
    return;
  }
  router.push(`/products/coupon/details/${info.value.couponId}`);
}

const promotionCodeId = route.params.id as string;

const currencyAmountList = shallowRef<CurrencyAndAmount[]>([]);
const info = ref<null | PromoCodeInfo>(null);
onMounted(async () => {
  const resp = await promoCodeInfo(promotionCodeId);
  info.value = resp;

  // 多币种
  if (resp.minimumSpend && Object.keys(resp.minimumSpend).length > 0) {
    currencyAmountList.value = Object.entries(resp.minimumSpend).map(
      ([k, v]) => {
        const obj: CurrencyAndAmount = {
          currency: k,
          amount: formatCurrencyAmount(v, k),
        };
        return obj;
      },
    );
  }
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

const usage = computed(() => {
  if (!info.value) {
    return '-';
  }
  const { maxRedemptionLimit, redemptionCount } = info.value;
  if (!maxRedemptionLimit) {
    return $t('product.coupon.exchangeCount', { count: redemptionCount });
  }
  return $t('product.coupon.exchangeCount2', {
    count: redemptionCount,
    maxCount: maxRedemptionLimit,
  });
});
</script>

<template>
  <div>
    <div v-if="info" class="container mb-10 mt-6 box-border flex flex-col">
      <Card size="small" :bordered="false" :body-style="{ padding: '0 16px' }">
        <div
          :class="
            cn(
              'flex items-center justify-between gap-4',
              'pt-4',
              'text-[13px] text-[#1a1a1a99]',
            )
          "
        >
          <div :class="cn('flex items-center gap-2')">
            <TagOutlined />
            <span>
              {{ $t('product.promoCode.title') }}
            </span>
          </div>

          <div
            :class="cn('cursor-pointer', 'hover:text-black/75')"
            @click="copyText(info.promotionCodeId)"
          >
            {{ info.promotionCodeId }}
            <CopyOutlined />
          </div>
        </div>

        <div :class="cn('flex items-center justify-between', 'border-b pb-4')">
          <span
            :class="
              cn(
                'text-[28px] font-bold text-[#1A1B25]',
                'shrink-0',
                'flex items-center gap-2',
              )
            "
          >
            {{ info.code }}
            <CopyOutlined
              :class="cn('text-[13px] font-normal', 'cursor-pointer')"
              :style="{ color: 'rgb(26, 27, 37)' }"
              @click="copyText(info.code)"
            />
          </span>
        </div>

        <div :class="cn('flex py-4')">
          <div :class="cn('flex flex-col gap-1')">
            <span class="text-[14px] text-[#687385]">
              {{ $t('product.coupon.name') }}
            </span>
            <span
              class="text-[14px] text-[#414552]"
              :class="cn('text-primary cursor-pointer font-semibold')"
              @click="toCouponPage"
            >
              {{ info.couponId }}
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
                {{ $t('product.coupon.validityPeriod') }}
              </span>
              <span class="text-[14px] text-[#414552]">
                {{ expiration }}
              </span>
            </div>
          </template>
        </div>
      </Card>

      <div :class="cn('flex flex-col gap-10', 'mt-5')">
        <!-- 优惠券详情 -->
        <PromoCodeInfoSection :info="info" />

        <!-- 币种信息 如果配置了多个币种 -->
        <CurrencySection
          v-if="currencyAmountList.length > 0"
          :amount-title="$t('product.coupon.minAmount')"
          :data-source="currencyAmountList"
        />
      </div>
    </div>
    <CouponSkeleton v-else />
  </div>
</template>

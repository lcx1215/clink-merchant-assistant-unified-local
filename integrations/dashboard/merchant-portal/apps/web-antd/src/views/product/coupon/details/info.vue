<script setup lang="ts">
import type { CouponInfo } from '#/api/product/coupon/model';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { Card, Descriptions, DescriptionsItem } from 'ant-design-vue';
import dayjs from 'dayjs';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { $t } from '#/locales';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';

interface Props {
  info: CouponInfo;
}

const props = defineProps<Props>();

const expiration = computed(() => {
  if (!props.info.validPeriodEnd) {
    return null;
  }
  return dayjs(props.info.validPeriodEnd).format('YYYY-MM-DD HH:mm:ss');
});

const validStr = computed(() => {
  return props.info.valid
    ? $t('product.coupon.logic.yes')
    : $t('product.coupon.logic.no');
});

const fixedAmountFirst = computed(() => {
  if (!props.info.fixedAmounts) {
    return null;
  }
  const list = Object.entries(props.info.fixedAmounts).map(
    ([k, v]) => `${k} ${formatCurrencyAmount(v, k)}`,
  );
  // 无
  if (list.length === 0) {
    return null;
  }
  // 只有一个
  if (list.length === 1) {
    return list[0];
  }
  // 多个
  return $t('product.coupon.moreItems', {
    main: list[0],
    count: list.length - 1,
  });
});

const durationTypeOptions = getDictOptions(DictEnum.coupon_duration_type);
</script>

<template>
  <div :class="cn('flex flex-col')">
    <SectionTitle class="py-3">
      {{ $t('product.coupon.details') }}
    </SectionTitle>

    <Card size="small" :bordered="false">
      <Descriptions class="product-coupon-info" :column="2" size="small">
        <DescriptionsItem label="ID">
          {{ info.couponId }}
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.valid')">
          {{ validStr }}
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.name')">
          {{ info.couponName }}
        </DescriptionsItem>

        <!-- 这两个只显示一个 -->
        <DescriptionsItem
          v-if="fixedAmountFirst"
          :label="$t('product.coupon.fixedAmountDiscount')"
        >
          {{ fixedAmountFirst }}
        </DescriptionsItem>
        <DescriptionsItem
          v-if="info.percentage"
          :label="$t('product.coupon.percentageDiscount')"
        >
          {{ info.percentage }} %
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.createTime')">
          <LocalTimeTooltip
            :value="dayjs(info.createTime).format('YYYY-MM-DD HH:mm:ss')"
          />
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.duration')">
          <!-- 有月份优先展示月份 -->
          <span v-if="info.durationMonths">
            {{ $t('product.coupon.ge_yue', { count: info.durationMonths }) }}
          </span>
          <DictTag
            v-else
            :value="info.durationType"
            :dicts="durationTypeOptions"
          />
        </DescriptionsItem>

        <DescriptionsItem
          v-if="info.maxRedemptionCount > 0"
          :label="$t('product.coupon.maxExchangeQuantity')"
        >
          {{ info.maxRedemptionCount }}
        </DescriptionsItem>
        <DescriptionsItem
          v-if="expiration"
          :label="$t('product.coupon.expirationDate')"
        >
          <LocalTimeTooltip :value="expiration" />
        </DescriptionsItem>
      </Descriptions>
    </Card>
  </div>
</template>

<style lang="scss">
.product-coupon-info {
  span.ant-descriptions-item-label {
    width: 180px;
    color: rgb(104 115 133);
  }

  span.ant-descriptions-item-content {
    color: #414552;
  }
}
</style>

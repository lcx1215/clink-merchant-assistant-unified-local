<script setup lang="ts">
import type { PromoCodeInfo } from '#/api/product/promo-code/model';

import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { $t } from '@vben/locales';
import { cn, formatDate } from '@vben/utils';

import { Card, Descriptions, DescriptionsItem } from 'ant-design-vue';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';

interface Props {
  info: PromoCodeInfo;
}

const props = defineProps<Props>();

const router = useRouter();
function toCustomerPage(customerId: string) {
  router.push(`/customers/details/${customerId}`);
}

const fixedAmountFirst = computed(() => {
  if (!props.info.minimumSpend) {
    return null;
  }
  const list = Object.entries(props.info.minimumSpend).map(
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
</script>

<template>
  <div :class="cn('flex flex-col')">
    <SectionTitle class="py-3">
      {{ $t('product.promoCode.details') }}
    </SectionTitle>

    <Card size="small" :bordered="false">
      <Descriptions class="product-coupon-info" :column="2" size="small">
        <DescriptionsItem :label="$t('product.coupon.createTime')">
          <LocalTimeTooltip
            :value="formatDate(info.createTime, 'YYYY-MM-DD HH:mm:ss')"
          />
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.minAmount')">
          {{ fixedAmountFirst ?? '-' }}
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.coupon.duration')">
          <LocalTimeTooltip
            v-if="info.validPeriodEnd"
            :value="formatDate(info.validPeriodEnd, 'YYYY-MM-DD HH:mm:ss')"
          />
          <template v-else>-</template>
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.promoCode.firstOrder')">
          {{
            info.firstOrderOnly
              ? $t('product.coupon.logic.yes')
              : $t('product.coupon.logic.no')
          }}
        </DescriptionsItem>

        <DescriptionsItem
          v-if="info.customers"
          :label="$t('product.promoCode.customer')"
        >
          <a
            v-for="c in info.customers"
            :key="c.customerId"
            :class="cn('text-primary mr-3')"
            href="#"
            @click.prevent="toCustomerPage(c.customerId)"
          >
            {{ c.name }}
          </a>
        </DescriptionsItem>

        <DescriptionsItem :label="$t('product.promoCode.code')">
          {{ info.code }}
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

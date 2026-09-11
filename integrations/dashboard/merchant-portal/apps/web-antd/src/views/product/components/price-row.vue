<script setup lang="ts">
import type { ExtInfoBo, Product } from '#/api/product/model';

import { computed } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Tag } from 'ant-design-vue';
import { uniqueId } from 'lodash-es';

import { formatCurrencyAmount, withThousandsSeparator } from '#/utils/currency';

import INRReviewTag from './inr-review-tag.vue';
import PriceTypeTags from './price-type-tags.vue';

const props = defineProps<{
  defaultPrice?: string;
  item: any;
}>();

const morePrice = computed(() => {
  if (props.item.extInfoBo) {
    const { priceCurrencyOptions } = props.item.extInfoBo as ExtInfoBo;
    const list = Object.entries(priceCurrencyOptions ?? {}).map(([k, v]) => ({
      // 唯一ID
      _id: uniqueId(),
      currency: k,
      unitAmount: v.unitAmount,
    }));
    // 为0 也不需要显示
    if (list.length === 0) {
      return null;
    }
    return list;
  }
  return null;
});

const isINRSubscriptionPrice = computed(() => {
  const price = props.item as Product['priceVoList'][number];
  return price.currency === 'INR' && price.priceType === 'SUBSCRIBE';
});
</script>

<template>
  <div class="p-3 pl-0">
    <div class="mb-2">
      <div class="flex flex-wrap items-center">
        <span class="text-[16px] font-semibold leading-[22px]">
          <!-- 保留两位小数 -->
          {{ item.currency }}
          {{ formatCurrencyAmount(Number(item.unitAmount), item.currency) }}
        </span>

        <span v-if="item?.recurringDetails?.transform_quantity?.divideBy">
          &nbsp; /
          {{
            withThousandsSeparator(
              String(item?.recurringDetails?.transform_quantity?.divideBy),
            )
          }}
          <span class="font-normal">{{ $t('product.unit') }}</span>
        </span>

        <Tag
          v-if="props.defaultPrice === item.priceId || item.isDefaultPrice"
          class="ml-2"
          color="blue"
          :bordered="false"
        >
          {{ $t('product.priceForm.default') }}
        </Tag>

        <!-- INR订阅产品需要审核 -->
        <INRReviewTag
          v-if="isINRSubscriptionPrice"
          :status="item?.extInfoBo?.auditStatus"
        />
      </div>

      <div v-if="morePrice" :class="cn('flex flex-wrap items-center', 'mt-1')">
        or&nbsp;
        <span v-for="(more, index) in morePrice" :key="more._id">
          {{ more.currency }}
          {{ formatCurrencyAmount(Number(more.unitAmount), more.currency) }}
          <span class="mx-2 font-medium" v-if="index < morePrice.length - 1">
            |
          </span>
        </span>
      </div>
    </div>
    <PriceTypeTags :item="item" />
  </div>
</template>

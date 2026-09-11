<script setup lang="ts">
import type { Price, RecurringDetails } from '#/api/product/price';

import { computed } from 'vue';

import { CreditCardOutlined, RetweetOutlined } from '@ant-design/icons-vue';

import { JSONParse } from '../helper';
import { priceTypeMap } from './common';

const props = defineProps<{ item: Price }>();

const priceTypeText = computed(() => {
  return priceTypeMap()[props.item.priceType as keyof typeof priceTypeMap];
});

const recurringDetails = computed(() => {
  return JSONParse<RecurringDetails>(props.item.recurringDetails);
});

const recurringIntervalText = computed(() => {
  const interval = recurringDetails.value.interval;
  if (interval === 'custom') {
    return `${recurringDetails.value.interval_count ?? 1} Days`;
  }
  if (interval === 'half_year') {
    return 'half year';
  }
  return interval;
});
</script>

<template>
  <div class="flex flex-wrap gap-[8px]">
    <div class="price-tag">
      <RetweetOutlined v-if="item.priceType === 'SUBSCRIBE'" />
      <CreditCardOutlined v-else />
      <span class="ml-2">{{ priceTypeText }}</span>
      <span v-if="item.priceType === 'SUBSCRIBE'">
        · Per {{ recurringIntervalText }}
      </span>
    </div>
    <!-- 包含免费试用 -->
    <div v-if="(recurringDetails.trial_period_days ?? 0) > 0" class="price-tag">
      <span class="icon-[emojione-v1--free-button] mr-2 size-[22px]"></span>
      {{ $t('product.priceForm.hasTrial') }}
      {{ recurringDetails.trial_period_days }}
      {{ $t('product.priceForm.trialUnit') }}
    </div>
  </div>
</template>

<style lang="scss" scoped>
.price-tag {
  @apply px-[12px] py-[4px] text-sm;

  position: relative;
  display: flex;
  align-items: center;
  width: fit-content;
  overflow: hidden;
  font-weight: 500;
  color: #30343d;
  background-color: #fafafa;
  border: 1px solid rgb(217 217 217);
  border-radius: 4px;
}
</style>

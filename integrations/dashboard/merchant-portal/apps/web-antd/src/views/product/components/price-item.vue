<script setup lang="ts">
import type { ExtInfoBo } from '#/api/product/price';

import { computed } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { MoreOutlined } from '@ant-design/icons-vue';
import { Button, Dropdown, Menu, MenuItem, Tag } from 'ant-design-vue';
import { uniqueId } from 'lodash-es';

import { formatCurrencyAmount, withThousandsSeparator } from '#/utils/currency';

import PriceTypeTags from './price-type-tags.vue';

const props = withDefaults(
  defineProps<{
    defaultPrice?: string;
    isEdit?: boolean;
    item: any;
  }>(),
  {
    isEdit: true,
    defaultPrice: undefined,
  },
);

const emit = defineEmits(['edit', 'copy', 'delete']);

const handleDropdownClick = (e: any) => {
  switch (e.key) {
    case 'copy': {
      emit('copy', props.item);
      break;
    }
    case 'delete': {
      emit('delete', props.item);
      break;
    }
    case 'edit': {
      emit('edit', props.item);
      break;
    }
  }
};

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
</script>

<template>
  <div class="flex items-center justify-between border-b border-gray-200 p-4">
    <div>
      <div
        class="flex items-center gap-[10px] text-[16px] font-semibold leading-[22px]"
      >
        {{ item.currency }}
        {{ formatCurrencyAmount(Number(item.unitAmount), item.currency) }}

        <span v-if="item?.recurringDetails?.transform_quantity?.divideBy">
          /
          {{
            withThousandsSeparator(
              String(item?.recurringDetails?.transform_quantity?.divideBy),
            )
          }}
          <span class="font-normal">{{ $t('product.unit') }}</span>
        </span>

        <Tag
          v-if="
            (props.defaultPrice && props.defaultPrice === item.priceId) ||
            item.isDefaultPrice
          "
          color="blue"
          :bordered="false"
        >
          {{ $t('product.priceForm.default') }}
        </Tag>
      </div>

      <div
        v-if="morePrice"
        :class="cn('flex flex-wrap items-center', 'mt-1 text-[14px]')"
      >
        or&nbsp;
        <span v-for="(more, index) in morePrice" :key="more._id">
          {{ more.currency }}
          {{ formatCurrencyAmount(Number(more.unitAmount), more.currency) }}
          <span class="mx-2 font-medium" v-if="index < morePrice.length - 1">
            |
          </span>
        </span>
      </div>

      <PriceTypeTags class="mt-2" :item="item" />
    </div>
    <div>
      <Dropdown placement="bottomRight" v-if="isEdit">
        <template #overlay>
          <Menu @click="handleDropdownClick">
            <MenuItem key="edit">{{ $t('pages.common.edit') }}</MenuItem>
            <!-- <MenuItem key="copy">复制</MenuItem> -->
            <MenuItem key="delete">{{ $t('pages.common.delete') }}</MenuItem>
          </Menu>
        </template>
        <Button>
          <template #icon>
            <MoreOutlined />
          </template>
        </Button>
      </Dropdown>
    </div>
  </div>
</template>

<style scoped>
.price-type {
  @apply rounded-[4px] bg-[#F0F2F4] px-[8px] py-[6px] text-center text-sm text-[#30343D];
}
</style>

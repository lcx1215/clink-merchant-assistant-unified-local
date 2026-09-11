<script setup lang="ts">
import type { ProductOption } from '#/api/product/model';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { productOptionList } from '#/api/product';
import { SectionTitle } from '#/components/common/index.js';

import ProductSelect from '../product-select.vue';

interface Props {
  /**
   * 当前选中的产品ID/价格ID
   */
  current: string[];
  /**
   * 选择类型
   */
  type: 'price' | 'product';
}

defineProps<Props>();

const productListRef = ref<ProductOption[]>([]);
const tableLoading = ref(false);
onMounted(async () => {
  tableLoading.value = true;

  const resp = await productOptionList();
  productListRef.value = resp.rows;

  tableLoading.value = false;
});
</script>

<template>
  <div :class="cn('flex flex-col')">
    <SectionTitle class="py-3">
      {{ $t('product.coupon.productOrPrice') }}
    </SectionTitle>

    <ProductSelect
      :type="type"
      :current="current"
      :product-list="productListRef"
      :hide-select="true"
      :readonly="true"
      :table-loading="tableLoading"
      :click-to-detail="true"
    />
  </div>
</template>

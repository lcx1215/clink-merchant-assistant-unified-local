<script setup lang="ts">
import type {
  PriceDTO,
  PriceWithProduct,
  TransformProductWithPriceOption,
} from './model';

import type { ProductOption } from '#/api/product/model';

import { computed } from 'vue';

import { getPopupContainer } from '@vben/utils';

import { Select } from 'ant-design-vue';
import { omit } from 'lodash-es';

import { formatCurrencyAmount } from '#/utils/currency';

import { ProductPriceTable } from './components';

interface Props {
  /**
   * 类型
   */
  type: 'price' | 'product';
  /**
   * 变量提升 产品列表
   */
  productList: ProductOption[];
  hideSelect?: boolean;
  readonly?: boolean;
  /**
   * 表格加载中 用于外部 加载产品接口时使用
   */
  tableLoading?: boolean;
  /**
   * 点击跳转到 产品/价格
   */
  clickToDetail?: boolean;
}

const props = defineProps<Props>();

const productListRef = computed(() => props.productList);
const computedProductList = computed<TransformProductWithPriceOption[]>(() => {
  // 勾选价格
  if (props.type === 'price') {
    const options: TransformProductWithPriceOption[] = productListRef.value.map(
      (product) => {
        const priceOptions = product.priceVoList.map((price) => {
          const amount = `${product.name} - ${formatCurrencyAmount(
            price.unitAmount,
            price.currency,
          )} ${price.currency}`;

          const priceWithProduct: PriceWithProduct = {
            label: amount,
            priceId: price.priceId,
            productId: product.productId,
            value: price.priceId,
            priceInfo: price,
            productName: product.name,
          };

          return priceWithProduct;
        });

        const productWithPrice: TransformProductWithPriceOption = {
          label: product.name,
          productId: product.productId,
          value: product.productId,
          productInfo: omit(product, 'priceVoList'),
          // 子选项 option
          options: priceOptions,
          optionsSize: priceOptions.length,
        };
        return productWithPrice;
      },
    );
    return options;
  }

  // 勾选产品
  if (props.type === 'product') {
    const options: TransformProductWithPriceOption[] = productListRef.value.map(
      (product) => {
        return {
          label: product.name,
          productId: product.productId,
          value: product.productId,
          productInfo: omit(product, 'priceVoList'),
          optionsSize: product.priceVoList.length,
        };
      },
    );
    return options;
  }
  return [];
});

function getTransformPriceWithProductIds() {
  if (props.type !== 'price') {
    return {};
  }
  console.log(computedProductList);
  // [产品ID, 价格ID[]]
  const list = computedProductList.value.map((product) => {
    return [
      product.productId,
      (product.options ?? []).map((item) => item.value),
    ] as [string, string[]];
  });

  const obj: PriceDTO = {};
  list.forEach((item) => {
    const [productId, priceIds] = item;

    current.value.forEach((priceId) => {
      if (priceIds.includes(priceId)) {
        // 初始化数组
        if (!obj[productId]) {
          obj[productId] = [];
        }
        obj[productId].push(priceId);
      }
    });
  });
  return obj;
}

const current = defineModel<string[]>('current', { required: true });

function handleDeleteItem(id: string) {
  console.log(id);
  console.log(current.value);
  current.value = current.value.filter((item) => item !== id);
}

function getSubmitData() {
  // 产品  直接返回id数组
  if (props.type === 'product') {
    return current.value;
  }
  // 价格 构建数据
  if (props.type === 'price') {
    return getTransformPriceWithProductIds();
  }
  return null;
}

defineExpose({
  getSubmitData,
});
</script>

<template>
  <div>
    <!-- {{ JSON.stringify(getTransformPriceWithProductIds(), null, 2) }}
    <div>
      {{ current }}
    </div> -->

    <Select
      v-if="!hideSelect"
      v-model:value="current"
      class="w-full"
      :options="computedProductList"
      mode="multiple"
      :get-popup-container="getPopupContainer"
      :max-tag-count="1"
      :placeholder="$t('ui.formRules.selectRequired')"
      :show-search="true"
      option-filter-prop="label"
      :loading="productList.length === 0"
      :disabled="productList.length === 0"
    >
      <template #option="option">
        <!-- 换行显示 -->
        <span class="whitespace-pre-line break-all">
          {{ option.label }}
        </span>
      </template>
    </Select>

    <ProductPriceTable
      class="mt-4"
      :readonly="readonly"
      :type="type"
      :current="current"
      :data-source="computedProductList"
      :table-loading="tableLoading"
      :click-to-detail="clickToDetail"
      @delete="handleDeleteItem"
    />
  </div>
</template>

<style lang="scss" scoped></style>

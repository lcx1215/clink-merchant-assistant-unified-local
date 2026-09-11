<script setup lang="ts">
import type {
  PriceWithProduct,
  TransformProductWithPriceOption,
} from '../model';

import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { cn } from '@vben/utils';

import { Image, Table } from 'ant-design-vue';

import PriceRow from '../../components/price-row.vue';

interface Props {
  /**
   * 类型
   */
  type: 'price' | 'product';
  /**
   * 当前选中的id 可能是productId 或者 priceId
   */
  current: string[];
  /**
   * 数据源
   */
  dataSource: TransformProductWithPriceOption[];
  /**
   * 只读  不允许删除
   */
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

const emit = defineEmits<{ delete: [id: string] }>();

const transformDataSource = computed(() => {
  if (props.type === 'product') {
    return props.dataSource.filter((item) => {
      return props.current.includes(item.productId);
    });
  }

  if (props.type === 'price') {
    // 找到所有匹配的ID 组装成数组
    const resultList: PriceWithProduct[] = [];
    props.current.forEach((priceId) => {
      const temp = props.dataSource.map((item) => item.options ?? []);
      const flatAllPriceList = temp.flat();
      const result = flatAllPriceList.find((item) => item.priceId === priceId);
      if (result) {
        resultList.push(result);
      }
    });
    return resultList;
  }

  return [];
});

function handleDeleteItem(id: string) {
  emit('delete', id);
}

const columns = [
  {
    title: '',
    dataIndex: 'custom',
  },
];

const tableHeight = ref(300);
const tableHeightStyle = computed(() => {
  return `${tableHeight.value}px`;
});

const router = useRouter();
function handleToDetails(record: any) {
  if (!props.clickToDetail) {
    return;
  }
  router.push(`/product/${record.productId}`);
}
</script>

<template>
  <div :class="cn('flex flex-col', 'rounded-[6px]', 'border')">
    <Table
      id="price-product-table"
      size="small"
      :data-source="transformDataSource"
      :show-header="false"
      :columns="columns"
      :pagination="false"
      :scroll="{ y: tableHeight }"
      :loading="tableLoading"
      :custom-row="
        (record) => {
          return {
            onClick: () => handleToDetails(record),
          };
        }
      "
      :row-class-name="clickToDetail ? 'cursor-pointer' : ''"
    >
      <template #bodyCell="{ record, column }">
        <template v-if="column.dataIndex === 'custom'">
          <div
            v-if="type === 'product'"
            :class="cn('flex items-center justify-between gap-4')"
          >
            <div :class="cn('flex items-center gap-2')">
              <Image
                class="rounded-[6px]"
                :src="record.productInfo.imageUrl"
                :width="40"
                :preview="false"
              />
              <div :class="cn('flex flex-col gap-1')">
                <span>{{ record.productInfo.name }}</span>
                <span class="text-[12px] text-[#ccc]">
                  {{ record.optionsSize }}个价格
                </span>
              </div>
            </div>
            <a-button
              v-if="!readonly"
              size="small"
              type="link"
              @click="handleDeleteItem(record.productId)"
            >
              {{ $t('pages.common.delete') }}
            </a-button>
          </div>

          <!-- 显示价格信息 -->
          <div
            v-if="type === 'price'"
            :class="cn('flex items-center justify-between gap-4', 'px-2')"
          >
            <div :class="cn('flex flex-col')">
              <span class="text-black/75">{{ record.productName }}</span>
              <PriceRow :item="record.priceInfo" />
            </div>

            <a-button
              v-if="!readonly"
              size="small"
              type="link"
              @click="handleDeleteItem(record.priceId)"
            >
              {{ $t('pages.common.delete') }}
            </a-button>
          </div>
        </template>
      </template>
    </Table>
  </div>
</template>

<style lang="scss">
/* stylelint-disable value-keyword-case */

// 占满高度 防止选中过少会产生挤压的效果
#price-product-table .ant-table-body {
  min-height: v-bind(tableHeightStyle);

  // 空状态 占满高度
  table[style]:has(tr.ant-table-placeholder) {
    min-height: v-bind(tableHeightStyle);
  }
}
</style>

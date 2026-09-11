<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { Product } from '#/api/product/model';

import { onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Input, InputSearch, Popconfirm, Select, Space } from 'ant-design-vue';
import { cloneDeep, pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { archiveProduct, productList } from '#/api/product';
import { ClearFilter, OptionsTag, SearchPopover } from '#/components/table';

import { priceDeleteConfirm } from './common';
import PriceDrawer from './components/price-drawer.vue';
import PriceTable from './components/price-table.vue';
import ProductDrawer from './components/product-drawer.vue';
import { activeOptions, columns } from './data';
import { priceReviewEvent } from './review/evnet';

const router = useRouter();

interface FormVales {
  /**
   * productId
   */
  productId: string;
  /**
   * 产品名称 input
   */
  name: string;
  /**
   * 是否可购买 options
   */
  isActive: string | undefined;
  /**
   * 时间范围 range
   */
  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  productId: '',
  name: '',
  isActive: undefined,
  date: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));
const submitFormValues = ref<Record<string, any>>({});

const gridOptions: VxeGridProps = {
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    pageSize: 10,
  },
  expandConfig: {
    iconOpen: 'vxe-icon-caret-right rotate90',
    iconClose: 'vxe-icon-caret-right',
    reserve: true,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await productList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  // 不开虚拟滚动 修改数据刷新表格会有问题 空白/错位
  scrollY: {
    enabled: true,
    gt: 0,
  },
  rowConfig: {
    keyField: 'productId',
  },
  cellConfig: {
    height: 62,
  },
  rowClassName: 'hover:cursor-pointer',
  align: 'left',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }: any) => {
      router.push(`/product/${row.productId}`);
    },
  },
});

const [ProductDrawerComp, drawerApi] = useVbenDrawer({
  connectedComponent: ProductDrawer,
});

const [PriceDrawerComp, priceDrawerApi] = useVbenDrawer({
  connectedComponent: PriceDrawer,
});

function handleAdd() {
  drawerApi.setData({}).open();
}

function handleEdit(record: Product) {
  drawerApi.setData({ productId: record.productId }).open();
}

async function handleArchive(row: Product, status: string) {
  await archiveProduct({
    productId: row.productId,
    isActive: status,
  });
  await tableApi.query();
}

// const handleDelete = async (row: any) => {
//   await productDelete(row.productId);
//   await tableApi.query();
// };

const handleSubmit = async (_values: any) => {
  // 老版本需要调用product进行default的更新
  // if (values.isDefaultPrice && values.priceId) {
  //   await productUpdate({
  //     productId: editProductId,
  //     defaultPrice: values.priceId,
  //   });
  // }
  await tableApi.query();
};

const handleDeletePrice = (item: any) => {
  // Modal.confirm({
  //   title: $t('product.priceForm.deleteTip'),
  //   onOk: async () => {
  //     await priceDelete(item.priceId);
  //     await tableApi.query();
  //   },
  // });
  priceDeleteConfirm(item, {
    async remoteCallback() {
      await tableApi.query();
    },
  });
};

const handleEditPrice = (item: any, row: Product) => {
  console.log(item);
  console.log(row);
  priceDrawerApi.setData({
    priceId: item.priceId,
    defaultPrice: row.defaultPrice,
    isEdit: true,
    productId: row.productId,
  });
  priceDrawerApi.open();
  // editProductId = row.productId;
};

async function handleFormSubmit() {
  submitFormValues.value = cloneDeep(formValues.value);

  // 格式化日期区间参数
  // if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
  //   submitFormValues.value.params = {
  //     beginTime: dayjs(formValues.value.date[0]).format('YYYY-MM-DD'),
  //     endTime: dayjs(formValues.value.date[1]).format('YYYY-MM-DD'),
  //   };
  // }

  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(submitFormValues.value, (value) => !!value);
  submitFormValues.value = filterParams as any;
  Reflect.deleteProperty(filterParams, 'date');
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

function handleFieldHide(field: keyof FormVales) {
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}

const options = activeOptions();
function optionsFormatter(v: string) {
  return options.find((item) => item.value === v)?.label ?? '';
}

// 监听审核改变事件
onMounted(() => {
  priceReviewEvent.on('reload', () => {
    tableApi.query();
  });
});
onUnmounted(() => {
  priceReviewEvent.off('reload');
});
</script>

<template>
  <div class="flex flex-col">
    <BasicTable class="h-[calc(100vh-200px)]">
      <template #toolbar-actions>
        <div class="flex w-full items-center gap-2">
          <InputSearch
            v-model:value="formValues.productId"
            class="w-[200px]"
            allow-clear
            placeholder="Product ID"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('product.name')"
            v-model:value="formValues.name"
            :show-condition="() => !!formValues.name"
            @hide="() => handleFieldHide('name')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.name"
              allow-clear
              class="w-full"
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('pages.common.status')"
            v-model:value="formValues.isActive"
            :show-condition="() => !!formValues.isActive"
            :formatter="optionsFormatter"
            @hide="() => handleFieldHide('isActive')"
            @submit="handleFormSubmit"
          >
            <Select
              :placeholder="$t('ui.formRules.selectRequired')"
              :options="options"
              allow-clear
              v-model:value="formValues.isActive"
            />
          </SearchPopover>
          <ClearFilter @click="handleReset" />
        </div>
      </template>
      <template #toolbar-tools>
        <a-button
          v-access:code="['portal:product:add']"
          type="primary"
          @click="handleAdd"
        >
          {{ $t('pages.common.add') }}
        </a-button>
      </template>
      <template #isActive="{ row }">
        <!-- <Tag v-if="row.isActive === '1'" color="blue">
          {{ $t('product.active') }}
        </Tag>
        <Tag v-else color="red">
          {{ $t('product.inactive') }}
        </Tag> -->
        <OptionsTag :options="activeOptions()" :value="row.isActive" />
      </template>
      <template #action="{ row }">
        <Space v-if="!row.mirroring">
          <a-button
            v-access:code="['portal:product:edit']"
            size="small"
            type="link"
            @click.stop="handleEdit(row)"
          >
            {{ $t('product.edit') }}
          </a-button>
          <Popconfirm
            v-if="row.isActive === '1'"
            :title="$t('product.archiveConfirm')"
            @click.stop
            @confirm="handleArchive(row, '0')"
          >
            <a-button
              v-access:code="['portal:product:edit']"
              size="small"
              type="link"
            >
              {{ $t('product.archive') }}
            </a-button>
          </Popconfirm>
          <Popconfirm
            v-else
            :title="$t('product.unarchiveConfirm')"
            @click.stop
            @confirm="handleArchive(row, '1')"
          >
            <a-button
              v-access:code="['portal:product:edit']"
              size="small"
              type="link"
              danger
            >
              {{ $t('product.unarchive') }}
            </a-button>
          </Popconfirm>
          <!-- <Popconfirm
            :title="$t('product.deleteConfirm')"
            @click.stop
            @confirm="handleDelete(row)"
          >
            <ghost-button danger>
              {{ $t('product.delete') }}
            </ghost-button>
          </Popconfirm> -->
        </Space>
      </template>
      <template #expand_content="{ row }">
        <div v-access:code="['product:price:list']" class="p-5">
          <PriceTable
            :data="row.priceVoList"
            :default-price="row.defaultPrice"
            @delete="handleDeletePrice"
            @edit="handleEditPrice($event, row)"
          />
        </div>
      </template>
    </BasicTable>
    <ProductDrawerComp @reload="tableApi.query()" />
    <PriceDrawerComp @submit="handleSubmit" />
  </div>
</template>

<style lang="scss" scoped>
// 去掉hover的颜色
:deep(.vxe-table--render-default .vxe-body--row.row--hover) {
  background-color: transparent;
}
</style>

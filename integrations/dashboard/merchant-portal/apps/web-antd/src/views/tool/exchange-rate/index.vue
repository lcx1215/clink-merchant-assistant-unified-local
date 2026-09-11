<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useVbenDrawer, useVbenModal } from '@vben/common-ui';

import { Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { exchangeRateList } from '#/api/tool/exchange-rate';

import { columns, querySchema } from './data';
import exchangeRateInfoDrawer from './exchange-rate-info-drawer.vue';
import exchangeRateModal from './exchange-rate-modal.vue';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 120,
    componentProps: {
      allowClear: true,
    },
  },
  schema: querySchema(),
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
  // 日期选择格式化
  fieldMappingTime: [
    [
      'createTime',
      ['searchCreateTimeFrom', 'searchCreateTimeTo'],
      ['YYYY-MM-DD', 'YYYY-MM-DD'],
    ],
  ],
};

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns,
  height: 'auto',
  keepSource: true,
  /**
   * fix: 高度不够产生滚动条  切换页码后 表头跟body滚动不跟随
   * 解决方案 开启虚拟滚动
   */
  scrollX: {
    enabled: true,
    gt: 0,
  },
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        return await exchangeRateList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...formValues,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  id: 'tools-exchangeRate-index',
};

const [ExchangeRateInfoDrawer, infoDrawerApi] = useVbenDrawer({
  connectedComponent: exchangeRateInfoDrawer,
});

const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      infoDrawerApi.setData({ record: row }).open();
    },
  },
});
const [ExchangeRateModal, modalApi] = useVbenModal({
  connectedComponent: exchangeRateModal,
});

function handleAdd() {
  modalApi.setData({});
  modalApi.open();
}
</script>

<template>
  <div class="h-[calc(100vh-120px)] overflow-hidden">
    <BasicTable table-title="Exchange Rate List">
      <template #toolbar-tools>
        <Space>
          <a-button v-if="false" type="primary" @click="handleAdd">
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
    </BasicTable>
    <ExchangeRateModal @reload="tableApi.query()" />
    <ExchangeRateInfoDrawer />
  </div>
</template>

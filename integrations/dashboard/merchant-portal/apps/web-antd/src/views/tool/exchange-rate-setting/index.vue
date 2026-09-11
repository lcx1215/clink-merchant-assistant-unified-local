<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useVbenModal } from '@vben/common-ui';

import { Popconfirm } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  disableRateConfig,
  exchangeRateSettingList,
} from '#/api/tool/exchange-rate-setting';

import { columns, querySchema } from './data';
import exchangeRateSettingModal from './exchange-rate-setting-modal.vue';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 80,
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
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        return await exchangeRateSettingList({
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
  id: 'tools-exchangeRate-setting',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {},
});

const [ExchangeRateSettingModal, modalApi] = useVbenModal({
  connectedComponent: exchangeRateSettingModal,
});

function handleAdd() {
  modalApi.setData({}).open();
}

async function handleDisable(row: any) {
  await disableRateConfig(row.exchangeRateConfigId);
  await tableApi.query();
}
</script>

<template>
  <div class="h-[calc(100vh-120px)] overflow-hidden">
    <BasicTable table-title="Exchange Rate Config List">
      <template #toolbar-tools>
        <a-button type="primary" @click="handleAdd">新增</a-button>
      </template>
      <template #action="{ row }">
        <Popconfirm
          placement="left"
          title="是否确认禁用, 禁用后不可恢复"
          @confirm="handleDisable(row)"
        >
          <!-- 启用的才能被禁用 其他状态无法禁用 -->
          <a-button v-if="['0'].includes(row.status)" size="small" type="link">
            禁用
          </a-button>
        </Popconfirm>
      </template>
    </BasicTable>
    <ExchangeRateSettingModal @reload="() => tableApi.query()" />
  </div>
</template>

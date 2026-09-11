<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useVbenModal } from '@vben/common-ui';

import { Popconfirm, Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { bankDelete, bankList } from '#/api/tool/bank';

import bankModal from './bank-modal.vue';
import { columns, querySchema } from './data';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 100,
    componentProps: {
      allowClear: true,
    },
  },
  schema: querySchema(),
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4',
};

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        return await bankList({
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
  align: 'left',
  showOverflow: false,
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
});

const [BankModal, modalApi] = useVbenModal({
  connectedComponent: bankModal,
});
function handleAdd() {
  modalApi.setData({}).open();
}

function handleEdit(record: any) {
  modalApi.setData({ record }).open();
}

async function handleDelete(record: any) {
  await bankDelete(record.bankCode);
  await tableApi.query();
}
</script>

<template>
  <div class="h-[calc(100vh-120px)] overflow-hidden">
    <BasicTable table-title="银行数据列表">
      <template #toolbar-tools>
        <Space>
          <a-button
            v-access:code="['bank:code:add']"
            type="primary"
            @click="handleAdd"
          >
            {{ $t('pages.common.add') }}
          </a-button>
        </Space>
      </template>
      <template #actions="{ row }">
        <a-button
          v-access:code="['bank:code:update']"
          size="small"
          type="link"
          @click="handleEdit(row)"
        >
          {{ $t('pages.common.edit') }}
        </a-button>
        <Popconfirm
          placement="left"
          title="确认删除？"
          @confirm="handleDelete(row)"
        >
          <a-button
            v-access:code="['bank:code:delete']"
            size="small"
            type="link"
            danger
            @click.stop=""
          >
            {{ $t('pages.common.delete') }}
          </a-button>
        </Popconfirm>
      </template>
    </BasicTable>
    <BankModal @reload="() => tableApi.query()" />
  </div>
</template>

<style lang="scss" scoped>
.payouts-title {
  font-size: 24px;
  font-weight: 600;
  line-height: 34px;
}
</style>

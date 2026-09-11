<script setup lang="ts">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { useVbenDrawer } from '@vben/common-ui';

import { Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { merchantAdminPayoutList } from '#/api/payout';
import MerchantPayoutInfo from '#/views/balances/components/merchant-payout-info.vue';

import { columns, querySchema } from './data';
import payoutDrawer from './payout-drawer.vue';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 100,
    componentProps: {
      allowClear: true,
    },
  },
  schema: querySchema(),
  wrapperClass: 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3',
  fieldMappingTime: [
    [
      'date',
      ['searchStartTime', 'searchEndTime'],
      ['YYYY-MM-DD 00:00:00', 'YYYY-MM-DD 23:59:59'],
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
  expandConfig: {
    iconOpen: 'vxe-icon-caret-right rotate90',
    iconClose: 'vxe-icon-caret-right',
    reserve: true,
    visibleMethod: ({ row }) => {
      return row.merchantDetails && row.merchantDetails.length > 0;
    },
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        const resp = await merchantAdminPayoutList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...formValues,
        });
        return resp;
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  columnConfig: {
    minWidth: 180,
  },
  cellConfig: {
    height: 80,
  },
  align: 'left',
  showOverflow: true,
  rowClassName: () => {
    if (!hasAccessByCodes(['balance:payout:get'])) {
      return '';
    }
    return 'hover:cursor-pointer';
  },
};

const { hasAccessByCodes } = useAccess();
const router = useRouter();
const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {
    cellClick: ({ column, row }) => {
      if (column.field === 'actions') {
        return;
      }
      if (!hasAccessByCodes(['balance:payout:get'])) {
        return;
      }
      router.push(`/platform/payout/${row.payoutId}`);
    },
  },
});

const [PayoutDrawer, payoutDrawerApi] = useVbenDrawer({
  connectedComponent: payoutDrawer,
});
function handleEdit(record: any) {
  payoutDrawerApi.setData({ record }).open();
}
</script>

<template>
  <div class="h-[calc(100vh-180px)]">
    <BasicTable>
      <template #toolbar-tools>
        <Space>
          <!-- <a-button>导出</a-button> -->
        </Space>
      </template>
      <template #actions="{ row }">
        <!-- 提现失败 取消 成功 审核未通过 不需要编辑 -->
        <a-button
          v-access:code="['balance:payout:update']"
          :disabled="[3, 4, 2, 5].includes(row.payoutStatus)"
          type="primary"
          link
          size="small"
          @click="handleEdit(row)"
        >
          {{ $t('pages.common.edit') }}
        </a-button>
      </template>
      <template #expand_content="{ row }">
        <MerchantPayoutInfo :data="row.merchantDetails" />
      </template>
    </BasicTable>
    <PayoutDrawer @reload="() => tableApi.query()" />
  </div>
</template>

<style lang="scss" scoped>
.payouts-title {
  font-size: 24px;
  font-weight: 600;
  line-height: 34px;
}

:deep(.bg-background-deep) {
  @apply bg-overlay-content;
}
</style>

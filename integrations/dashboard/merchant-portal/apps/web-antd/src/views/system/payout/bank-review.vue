<script setup lang="tsx">
import type { VbenFormProps } from '@vben/common-ui';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { useVbenDrawer, useVbenModal } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';

import { Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { reviewBankList } from '#/api/tool/bank';
import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';
import { renderDict } from '#/utils/render';
import { BankView } from '#/views/balances/components';

import reviewInfoDrawer from './review-info-drawer.vue';
import reviewModal from './review-modal.vue';

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 100,
    componentProps: {
      allowClear: true,
    },
  },
  schema: [
    {
      fieldName: 'status',
      label: $t('balance.bank.status'),
      component: 'Select',
      componentProps: {
        options: getDictOptions(DictEnum.merchant_settlement_account_status),
        showSearch: true,
      },
    },
    {
      fieldName: 'merchantSettlementId',
      label: 'ID',
      component: 'Input',
    },
    {
      fieldName: 'merchantId',
      label: $t('balance.bank.merchantId'),
      component: 'Input',
    },
    {
      fieldName: 'merchantName',
      label: $t('balance.payout.merchantName'),
      component: 'Input',
    },
    {
      fieldName: 'date',
      label: $t('balance.bank.date'),
      component: 'RangePicker',
    },
  ],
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
  columns: [
    {
      title: $t('balance.payout.merchantId'),
      field: 'merchantId',
    },
    {
      title: $t('settings.merchant.name'),
      field: 'merchantName',
    },
    {
      title: 'ID',
      field: 'merchantSettlementId',
    },
    {
      title: $t('balance.created'),
      field: 'createTime',
    },
    {
      title: $t('balance.payoutAccount'),
      field: 'account',
      slots: {
        default: ({ row }) => {
          return <BankView bank={row} />;
        },
      },
    },
    {
      title: $t('pages.common.status'),
      field: 'status',
      slots: {
        default: ({ row }) => {
          return renderDict(
            row.status,
            DictEnum.merchant_settlement_account_status,
          );
        },
      },
    },
    {
      title: $t('balance.failureMessage'),
      field: 'reviewFailMessage',
    },
    {
      title: $t('pages.common.action'),
      field: 'actions',
      width: 'auto',
      fixed: 'right',
      slots: {
        default: 'actions',
      },
    },
  ],
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        const resp = await reviewBankList({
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
  align: 'left',
  cellConfig: {
    height: 60,
  },
  showOverflow: true,
  rowClassName: 'hover:cursor-pointer',
};

const [ReviewInfoDrawer, infoDrawerApi] = useVbenDrawer({
  connectedComponent: reviewInfoDrawer,
});
const [BasicTable, tableApi] = useVbenVxeGrid({
  formOptions,
  gridOptions,
  gridEvents: {
    cellClick: ({ column, row }) => {
      if (column.field === 'actions') {
        return;
      }
      infoDrawerApi.setData({ id: row.merchantSettlementId }).open();
    },
  },
});

const [ReviewModal, modalApi] = useVbenModal({
  connectedComponent: reviewModal,
});

function handleReview(row: any) {
  modalApi.setData({ id: row.merchantSettlementId }).open();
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
        <a-button
          v-if="row.status === '0'"
          v-access:code="['portal:ban_account:audit']"
          type="primary"
          link
          size="small"
          @click="handleReview(row)"
        >
          Review
        </a-button>
      </template>
    </BasicTable>
    <ReviewModal @reload="() => tableApi.query()" />
    <ReviewInfoDrawer />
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

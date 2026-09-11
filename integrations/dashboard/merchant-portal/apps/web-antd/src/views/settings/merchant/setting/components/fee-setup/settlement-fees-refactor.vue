<script setup lang="ts">
import type { VbenFormProps } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { Card, message, Modal, Space } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getFeeContractList, updateFeeContract } from '#/api/settlement';
import { $t } from '#/locales';

import { usePathMerchantId } from './common';
import { columns, editRules, querySchema } from './data';

const merchantId = usePathMerchantId();

const formOptions: VbenFormProps = {
  commonConfig: {
    labelWidth: 80,
    componentProps: {
      allowClear: true,
    },
  },
  showCollapseButton: false,
  layout: 'vertical',
  schema: querySchema(),
  wrapperClass:
    'grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6',
};

const gridOptions: VxeGridProps = {
  editConfig: {
    trigger: 'click',
    mode: 'cell',
    showStatus: true,
  },
  columns: columns(),
  editRules: editRules(),
  // height: 'auto',
  minHeight: 500,
  keepSource: true,
  pagerConfig: {
    pageSize: 10,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        const resp = await getFeeContractList(merchantId, {
          pageSize: page.pageSize,
          pageNum: page.currentPage,
          ...formValues,
        });
        resp.rows.forEach((item) => {
          item.feeRate = String(item.feeRate);
          item.fixedFee = String(item.fixedFee);
        });

        return resp;
      },
    },
  },
  toolbarConfig: {},
  cellConfig: {
    height: 50,
  },
  rowConfig: {
    keyField: 'id',
    isHover: false,
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  formOptions,
});

async function handleSave(row: any) {
  const validError = await tableApi.grid.validate(row);
  if (validError) {
    if (validError.effectiveTime) {
      message.error($t('merchant.fee.effectiveTimeRequired'));
    }
    return;
  }
  Modal.confirm({
    title: $t('merchant.fee.updateFeeConfig'),
    content: $t('merchant.fee.updateFeeConfigConfirm'),
    onOk: async () => {
      const data = {
        id: row.id,
        feeRate: row.feeRate,
        fixedFee: row.fixedFee,
        effectiveTime: row.effectiveTime,
        merchantId,
      };
      await updateFeeContract(data);
      await tableApi.query();
    },
  });
}
</script>

<template>
  <Card :title="$t('merchant.fee.settlementFee')">
    <BasicTable>
      <template #action="{ row }">
        <Space v-access:code="['settlementfeeContract:edit']">
          <a-button
            class="vxe-table--ignore-clear"
            type="primary"
            size="small"
            @click.stop.prevent="handleSave(row)"
          >
            {{ $t('merchant.fee.save') }}
          </a-button>
        </Space>
      </template>
    </BasicTable>
  </Card>
</template>

<style lang="scss" scoped>
:deep(.vxe-grid--form-wrapper) {
  > div {
    padding-bottom: 12px;
  }
}
</style>

<style lang="scss" scoped>
:deep(.ant-card-body) {
  padding: 16px;
}

:deep(.vxe-cell--valid-error-tip) {
  // --vxe-ui-table-validate-error-color: #1677ff;

  .vxe-cell--valid-error-wrapper {
    padding: 6px 8px;
    font-size: 14px;
    line-height: 16px;
    white-space: nowrap;
  }
}

:deep(.vxe-body--column:has(.ant-picker)) {
  /**
  提示信息展示在最上面
  */
  .vxe-cell--valid-error-tip {
    bottom: 100%;
  }
}
</style>

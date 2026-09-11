<script setup lang="tsx">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { migrationErrorList } from '#/api/migration';
import { LocalTimeTooltip } from '#/components/common';

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    highlight: true,
    reserve: true,
    trigger: 'row',
  },
  columns: [
    {
      title: $t('settings.migration.monitor.errorModal.objectId'),
      field: 'objectId',
      align: 'left',
      slots: {
        default: ({ row }) => {
          return <span class={'font-mono text-[13px]'}>{row.objectId}</span>;
        },
      },
      width: 250,
    },
    {
      title: $t('settings.migration.monitor.errorModal.name'),
      field: 'objectName',
      align: 'left',
      width: 200,
      visible: false,
    },
    {
      title: $t('settings.migration.monitor.errorModal.errorMessage'),
      field: 'errorMessage',
      align: 'left',
      slots: {
        default: ({ row }) => {
          return (
            <code class={'font-mono font-medium'}>{row.errorMessage}</code>
          );
        },
      },
    },
    {
      title: $t('settings.migration.monitor.errorModal.time'),
      field: 'time',
      width: 160,
      slots: {
        default: ({ row }) => {
          return <LocalTimeTooltip value={row.time} />;
        },
      },
    },
  ],
  keepSource: true,
  size: 'small',
  minHeight: 400,
  pagerConfig: {
    pageSize: 10,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }, formValues = {}) => {
        const resp = await migrationErrorList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          objectType: currentData.value.objectType,
          taskId: currentData.value.taskId,
          ...formValues,
        });

        // 有objectName时，显示Name列
        const showNameColumn = resp.rows
          .map((item) => item.objectName)
          .some((item) => !!item);
        if (showNameColumn) {
          tableApi.grid.showColumn('objectName');
        } else {
          tableApi.grid.hideColumn('objectName');
        }
        return resp;
      },
    },
  },
  rowConfig: {
    keyField: 'id',
    isHover: false,
    isCurrent: false,
  },
  toolbarConfig: {
    enabled: false,
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({ gridOptions });

const currentData = ref<{ objectType: string; taskId: string }>({
  objectType: '',
  taskId: '',
});
const [BasicModal, modalApi] = useVbenModal({
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      tableApi.grid.clearCheckboxRow();
      return null;
    }
    const data = modalApi.getData() as {
      objectType: string;
      taskId: string;
    };
    currentData.value = data;
  },
  footer: false,
  fullscreenButton: false,
});
</script>

<template>
  <BasicModal
    class="w-[1000px]"
    :title="$t('settings.migration.monitor.errorModal.title')"
  >
    <BasicTable />
  </BasicModal>
</template>

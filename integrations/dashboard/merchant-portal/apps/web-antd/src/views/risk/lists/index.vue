<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { ListDimension, ListEntry, ListType } from '#/api/risk/model';

import { h, onMounted, ref } from 'vue';

import { Page, useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Button,
  Card,
  message,
  Modal,
  Select,
  TabPane,
  Tabs,
  Upload,
} from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  listEntries,
  listEntryRemove,
  listImport,
  listSummary,
} from '#/api/risk';
import { LocalTimeTooltip } from '#/components/common';

import { formatRiskTime } from '../utils';
import EntryFormModal from './entry-form-modal.vue';

const CSV_MAX_ROWS = 1000;

// 与后端 CsvImportHelper.TEMPLATE_CONTENT 保持一致；模板纯静态，前端本地生成
// 避免依赖后端 + Sa-Token + blob 链路（曾出现 401 响应被当作 CSV 下载的情况）
const CSV_TEMPLATE_CONTENT =
  '# Risk list import template (UTF-8 / CSV)\n' +
  '# Columns: type,value,reason  (header row required)\n' +
  '# type values (case-insensitive): customer_id / email / bin / ip / device_fingerprint\n' +
  '# IP supports CIDR (e.g. 192.0.2.0/24). BIN auto-truncated to first 6 digits.\n' +
  '# EMAIL values are stored as wallet-compatible customer email hashes after import.\n' +
  '# Fill the actual customer/email/bin/ip/fingerprint value in the value column.\n' +
  '# If a reason contains a comma, wrap the column in double quotes.\n' +
  'type,value,reason\n';

const currentListType = ref<ListType>('BLACK');
const dimensionFilter = ref<ListDimension | undefined>(undefined);
const blackCount = ref(0);
const whiteCount = ref(0);

function getListDisplayValue(row: ListEntry) {
  return row.displayValue || row.value;
}

const gridOptions: VxeGridProps = {
  height: 'auto',
  rowConfig: { keyField: 'entryId', isHover: true, useKey: true },
  columns: [
    {
      field: 'dimension',
      title: $t('page.riskControl.listsPage.columns.dimension'),
      width: 140,
      slots: {
        default: ({ row }: { row: ListEntry }) =>
          h(
            'span',
            $t(
              `page.riskControl.listDimension.${row.dimension.toLowerCase()}` as any,
            ),
          ),
      },
    },
    {
      field: 'value',
      title: $t('page.riskControl.listsPage.columns.value'),
      minWidth: 220,
      slots: {
        default: ({ row }: { row: ListEntry }) =>
          h('code', { class: 'font-mono' }, getListDisplayValue(row)),
      },
    },
    {
      field: 'reason',
      title: $t('page.riskControl.listsPage.columns.reason'),
      minWidth: 180,
    },
    {
      field: 'createdBy',
      title: $t('page.riskControl.listsPage.columns.createdBy'),
      width: 150,
    },
    {
      field: 'createdAt',
      title: $t('page.riskControl.listsPage.columns.createdAt'),
      width: 180,
      slots: {
        default: ({ row }: { row: ListEntry }) =>
          h(LocalTimeTooltip, { value: formatRiskTime(row.createdAt) }),
      },
    },
    {
      field: 'actions',
      title: $t('page.riskControl.common.actions'),
      width: 100,
      fixed: 'right',
      slots: {
        default: ({ row }: { row: ListEntry }) =>
          h(
            'a',
            {
              class: 'text-red-500',
              onClick: () => handleRemove(row),
            },
            $t('page.riskControl.common.delete'),
          ),
      },
    },
  ],
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const resp = await listEntries({
          listType: currentListType.value,
          dimension: dimensionFilter.value,
          page: page.currentPage,
          size: page.pageSize,
        });
        const total = resp.total ?? 0;
        if (currentListType.value === 'BLACK') {
          blackCount.value = total;
        } else {
          whiteCount.value = total;
        }
        return { rows: resp.records, total };
      },
    },
  },
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

const [FormModal, formModalApi] = useVbenModal({
  connectedComponent: EntryFormModal,
});

function onTabChange() {
  gridApi.query();
}

function onDimChange() {
  gridApi.query();
}

function handleAdd() {
  formModalApi.setData({ listType: currentListType.value });
  formModalApi.open();
}

function handleFormReload() {
  gridApi.query();
  loadSummary();
}

async function handleRemove(row: ListEntry) {
  if (!row.entryId) {
    return;
  }
  Modal.confirm({
    title: $t('page.riskControl.common.confirm'),
    content: $t('page.riskControl.listsPage.deleteConfirm', {
      dimension: $t(
        `page.riskControl.listDimension.${row.dimension.toLowerCase()}` as any,
      ),
      value: getListDisplayValue(row),
    }),
    onOk: async () => {
      await listEntryRemove(row.entryId!);
      await gridApi.query();
      await loadSummary();
    },
  });
}

function handleDownloadTemplate() {
  // UTF-8 BOM 保证 Excel 中文不乱码
  const bom = new Uint8Array([239, 187, 191]);
  const blob = new Blob([bom, CSV_TEMPLATE_CONTENT], {
    type: 'text/csv;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'risk-list-template.csv';
  document.body.append(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

async function loadSummary() {
  try {
    const resp = await listSummary();
    blackCount.value = resp.blackCount ?? 0;
    whiteCount.value = resp.whiteCount ?? 0;
  } catch {
    blackCount.value = 0;
    whiteCount.value = 0;
  }
}

// 与后端 CsvImportHelper.parse 对齐：忽略空行、# 注释行、type 起头的 header 行
function countCsvDataRows(text: string): number {
  let count = 0;
  let headerSeen = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }
    if (!headerSeen && line.toLowerCase().startsWith('type,')) {
      headerSeen = true;
      continue;
    }
    headerSeen = true;
    count++;
  }
  return count;
}

async function handleBeforeUpload(file: File) {
  // 前端预检：数据行数 ≤ 1000（忽略注释/header）
  try {
    const text = await file.text();
    if (countCsvDataRows(text) > CSV_MAX_ROWS) {
      message.error($t('page.riskControl.listsPage.csv.limitExceeded'));
      return Upload.LIST_IGNORE;
    }
  } catch (error: any) {
    message.error(error?.message || $t('page.riskControl.listsPage.csv.fail'));
    return Upload.LIST_IGNORE;
  }
  // 自定义上传：拦截后自己调接口；后端错误信息原样透出
  try {
    const imported = await listImport(file, currentListType.value);
    message.success(
      $t('page.riskControl.listsPage.csv.success', { count: imported }),
    );
    await gridApi.query();
    await loadSummary();
  } catch (error: any) {
    message.error(
      error?.response?.data?.msg ||
        error?.message ||
        $t('page.riskControl.listsPage.csv.fail'),
    );
  }
  // 阻止 a-upload 自动上传
  return Upload.LIST_IGNORE;
}

const dimensionOptions = [
  {
    value: 'CUSTOMER_ID',
    label: $t('page.riskControl.listDimension.customer_id'),
  },
  { value: 'EMAIL', label: $t('page.riskControl.listDimension.email') },
  { value: 'BIN', label: $t('page.riskControl.listDimension.bin') },
  { value: 'IP', label: $t('page.riskControl.listDimension.ip') },
  {
    value: 'DEVICE_FINGERPRINT',
    label: $t('page.riskControl.listDimension.device_fingerprint'),
  },
];

onMounted(() => {
  loadSummary();
});
</script>

<template>
  <Page>
    <div class="container flex flex-col gap-2">
      <Card size="small" :bordered="false">
        <Tabs v-model:active-key="currentListType" @change="onTabChange">
          <TabPane
            key="BLACK"
            :tab="
              $t('page.riskControl.listsPage.tabs.black', { count: blackCount })
            "
          />
          <TabPane
            key="WHITE"
            :tab="
              $t('page.riskControl.listsPage.tabs.white', { count: whiteCount })
            "
          />
        </Tabs>

        <div class="mb-3 flex flex-wrap items-center gap-2">
          <Select
            v-model:value="dimensionFilter"
            :placeholder="$t('page.riskControl.listsPage.columns.dimension')"
            :allow-clear="true"
            class="w-44"
            :options="dimensionOptions"
            @change="onDimChange"
          />
          <Button @click="handleDownloadTemplate">
            ⬇ {{ $t('page.riskControl.listsPage.downloadTemplate') }}
          </Button>
          <Upload
            :show-upload-list="false"
            accept=".csv"
            :before-upload="handleBeforeUpload"
          >
            <Button>📤 {{ $t('page.riskControl.listsPage.importCsv') }}</Button>
          </Upload>
          <Button type="primary" class="ml-auto" @click="handleAdd">
            + {{ $t('page.riskControl.listsPage.addEntry') }}
          </Button>
        </div>
      </Card>

      <div class="mt-2 h-[calc(100vh-280px)]">
        <Grid />
      </div>

      <FormModal @reload="handleFormReload" />
    </div>
  </Page>
</template>

<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { PspBillRow } from '#/api/system/pspbill/model';

import { computed, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { DownloadOutlined } from '@ant-design/icons-vue';
import { Button, message, Select } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { pspBillDownload, pspBillList } from '#/api/system/pspbill';
import { ClearFilter, useSearchForm } from '#/components/table';
import { getDictOptions } from '#/utils/dict';
import { downloadByData } from '#/utils/file/download';

import { channelSelectOptions } from './channel';
import MonthRangePicker from './components/month-range-picker.vue';
import { columns } from './data';
import { parseContentDispositionFilename } from './helpers';

import './styles.scss';

interface FormValues {
  /** 未选 = 全部，调接口前以 falsy 剔除 */
  channelCode?: string;
  /** 报告类型，取自字典 channel_bill_query_type：未选 = 全部，直接作为 dataType 传后端 */
  dataType?: string;
  /** 起始月份首日，格式 yyyy-MM-dd */
  start?: string;
  /** 结束月份末日，格式 yyyy-MM-dd */
  end?: string;
}

/** 默认筛选条件全部不选：时间范围 / 渠道 / 报告类型均显示占位符，语义为全部。 */
function buildDefaultValues(): FormValues {
  return {
    channelCode: undefined,
    dataType: undefined,
    start: undefined,
    end: undefined,
  };
}

const filterChannelOptions = computed(() => channelSelectOptions());
const filterDataTypeOptions = getDictOptions(DictEnum.channel_bill_query_type);

const { formValues, submitFormValues, handleFormSubmit } =
  useSearchForm<FormValues>({
    initialValues: buildDefaultValues(),
    onSubmit: () => tableApi.reload(),
    afterSubmit: () => tableApi.reload(),
  });

const totalCount = ref(0);

const selectedRange = {
  get value() {
    return { start: formValues.value.start, end: formValues.value.end };
  },
};

function onRangeChange(v: { end?: string; start?: string }) {
  formValues.value.start = v.start;
  formValues.value.end = v.end;
  handleFormSubmit();
}

/** 重置筛选：重新计算「当前」默认区间，避免沿用过期默认值 */
function handleClearFilter() {
  Object.assign(formValues.value, buildDefaultValues());
  handleFormSubmit();
}

const gridOptions: VxeGridProps<PspBillRow> = {
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {
    pageSize: 10,
  },
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const { channelCode, dataType, ...rest } = submitFormValues.value;
        const resp = await pspBillList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...rest,
          ...(channelCode ? { channelCode } : {}),
          // 报告类型取自字典 channel_bill_type，选中值即后端 dataType 码值
          ...(dataType ? { dataType } : {}),
        });
        totalCount.value = resp.total ?? 0;
        return resp;
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  columnConfig: {
    minWidth: 120,
  },
  align: 'left',
  showOverflow: true,
  cellConfig: {
    height: 56,
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({ gridOptions });

/**
 * 下载并校验响应：后端可能在 HTTP 200 下返回 JSON 错误体（如凭证缺失），
 * 此时 blob.type 为 json/text，按业务错误抛出，避免存成损坏的 zip + 假成功。
 * 文件名取后端 Content-Disposition，前端不再拼名。
 */
async function downloadZip(
  ids: string[],
): Promise<{ blob: Blob; filename: string }> {
  const response = await pspBillDownload(ids);
  const blob = response.data;
  if (/json|text/i.test(blob.type)) {
    let msg = '';
    try {
      const parsed = JSON.parse(await blob.text());
      msg = parsed?.msg ?? parsed?.message ?? '';
    } catch {
      // 非 JSON 文本，落到通用错误文案
    }
    const err = new Error(msg) as Error & { isBiz?: boolean };
    err.isBiz = Boolean(msg);
    throw err;
  }
  return {
    blob,
    filename: parseContentDispositionFilename(
      response.headers['content-disposition'],
    ),
  };
}

async function handleDownloadRow(row: PspBillRow) {
  const hide = message.loading($t('pages.common.downloadLoading'), 0);
  try {
    const { blob, filename } = await downloadZip([row.id]);
    downloadByData(blob, filename, 'application/zip');
    message.success(
      $t('balance.channelBills.toast.downloaded', { name: filename }),
    );
  } catch (error) {
    console.error(error);
    const biz = (error as { isBiz?: boolean })?.isBiz;
    message.error(
      biz
        ? (error as Error).message
        : $t('balance.channelBills.toast.downloadFailed'),
    );
  } finally {
    hide();
  }
}

async function handleDownloadPage() {
  const rows = (tableApi.grid?.getData?.() ?? []) as PspBillRow[];
  if (rows.length === 0) {
    message.info($t('balance.channelBills.toast.noDownloadable'));
    return;
  }
  const ids = rows.map((r) => r.id);
  const hide = message.loading($t('pages.common.downloadLoading'), 0);
  try {
    const { blob, filename } = await downloadZip(ids);
    downloadByData(blob, filename, 'application/zip');
    message.success(
      $t('balance.channelBills.toast.batchDownloaded', { count: ids.length }),
    );
  } catch (error) {
    console.error(error);
    const biz = (error as { isBiz?: boolean })?.isBiz;
    message.error(
      biz
        ? (error as Error).message
        : $t('balance.channelBills.toast.downloadFailed'),
    );
  } finally {
    hide();
  }
}
</script>

<template>
  <div class="cb-channel-bills mt-[18px] flex flex-col">
    <!-- 所有筛选条件 + 清空筛选器：一行 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <MonthRangePicker
        :value="selectedRange.value"
        @update:value="onRangeChange"
      />
      <Select
        v-model:value="formValues.channelCode"
        :options="filterChannelOptions"
        :placeholder="$t('balance.channelBills.filter.channel')"
        allow-clear
        class="w-[200px]"
        @change="handleFormSubmit"
      />
      <Select
        v-model:value="formValues.dataType"
        :options="filterDataTypeOptions"
        :placeholder="$t('balance.channelBills.filter.dataType')"
        allow-clear
        class="w-[200px]"
        @change="handleFormSubmit"
      />
      <ClearFilter @click="handleClearFilter" />
    </div>

    <!-- 表格 -->
    <BasicTable class="h-[calc(100vh-300px)]">
      <!-- 左上角：统计 -->
      <template #toolbar-actions>
        <span class="text-[13px] font-medium text-[#30343D]">
          {{ $t('balance.channelBills.count', { n: totalCount }) }}
        </span>
      </template>
      <!-- 右上角：下载本页全部 + 功能按钮 -->
      <template #toolbar-tools>
        <Button @click="handleDownloadPage">
          <template #icon>
            <DownloadOutlined />
          </template>
          {{ $t('balance.channelBills.downloadPage') }}
        </Button>
      </template>

      <template #actions="{ row }">
        <Button type="link" size="small" @click="handleDownloadRow(row)">
          {{ $t('balance.channelBills.action.download') }}
        </Button>
      </template>
    </BasicTable>
  </div>
</template>

<style lang="scss" scoped>
// 空数据隐藏分页
:deep(.vxe-grid) {
  &:has(.vxe-table.is--empty) {
    .vxe-grid--pager-wrapper {
      display: none;
    }
  }
}
</style>

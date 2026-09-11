<script setup lang="ts">
import type { TableColumnsType } from 'ant-design-vue';

import { computed, ref } from 'vue';

import { ReloadOutlined, SettingOutlined } from '@ant-design/icons-vue';
import {
  Button,
  Checkbox,
  CheckboxGroup,
  Pagination,
  Popover,
  Select,
  Table,
  Tag,
} from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { $t } from '#/locales';

defineOptions({
  name: 'DataInsightTransactionTable',
});

defineProps<{
  exporting?: boolean;
  loading?: boolean;
  pageNum: number;
  pageSize: number;
  rows: TransactionRecord[];
  total: number;
}>();

const emit = defineEmits<{
  export: [];
  pageChange: [pageNum: number, pageSize: number];
  refresh: [];
}>();

type PaymentStatus =
  | 'canceled'
  | 'closed'
  | 'created'
  | 'disputed'
  | 'failed'
  | 'nextAction'
  | 'partialRefunded'
  | 'pending'
  | 'refundClosed'
  | 'refundCreated'
  | 'refunded'
  | 'refundFailed'
  | 'refunding'
  | 'succeeded'
  | 'unknown';

interface TransactionRecord {
  amount: number;
  cardLastFour: string;
  cardScheme: string;
  channel: string;
  channelTransactionId: string;
  country: string;
  currency: string;
  customerEmail: string;
  customerId: string;
  date: string;
  errorCode?: string;
  errorMessageZh?: string;
  executionDetailId?: string;
  flag3DS?: null | number;
  ipCountry: string;
  issuerRegion: string;
  merchantOrderId: string;
  orderId: string;
  paymentDetailStatus: PaymentStatus;
  paymentId: string;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  priceId: string;
  productId: string;
  retry?: boolean | null;
  routingStrategyName: string;
  rowKey: string;
  transactionMode: string;
}

type ColumnKey =
  | 'errorReason'
  | keyof Pick<
      TransactionRecord,
      | 'amount'
      | 'cardLastFour'
      | 'cardScheme'
      | 'channel'
      | 'channelTransactionId'
      | 'customerEmail'
      | 'customerId'
      | 'date'
      | 'flag3DS'
      | 'ipCountry'
      | 'issuerRegion'
      | 'merchantOrderId'
      | 'orderId'
      | 'paymentDetailStatus'
      | 'paymentId'
      | 'paymentMethod'
      | 'paymentStatus'
      | 'priceId'
      | 'productId'
      | 'retry'
      | 'routingStrategyName'
      | 'transactionMode'
    >;

const COLUMN_STORAGE_KEY = 'data-insights-core-metrics-transaction-columns-v4';
const LEGACY_COLUMN_STORAGE_KEYS = [
  'data-insights-core-metrics-transaction-columns-v3',
  'data-insights-core-metrics-transaction-columns-v2',
];
const defaultColumnKeys: ColumnKey[] = [
  'orderId',
  'merchantOrderId',
  'paymentId',
  'amount',
  'date',
  'customerEmail',
  'paymentMethod',
  'channel',
  'paymentStatus',
  'paymentDetailStatus',
  'errorReason',
];

const allColumnKeys: ColumnKey[] = [
  'orderId',
  'merchantOrderId',
  'paymentId',
  'channelTransactionId',
  'amount',
  'date',
  'customerId',
  'customerEmail',
  'transactionMode',
  'paymentMethod',
  'channel',
  'flag3DS',
  'retry',
  'ipCountry',
  'issuerRegion',
  'cardScheme',
  'cardLastFour',
  'routingStrategyName',
  'productId',
  'priceId',
  'paymentStatus',
  'paymentDetailStatus',
  'errorReason',
];

function loadColumnKeys() {
  if (typeof window === 'undefined') {
    return [...defaultColumnKeys];
  }
  try {
    const rawValue = window.localStorage.getItem(COLUMN_STORAGE_KEY);
    if (rawValue) {
      const parsedValue = JSON.parse(rawValue) as string[];
      const validKeys = parsedValue.filter((key): key is ColumnKey =>
        allColumnKeys.includes(key as ColumnKey),
      );
      return validKeys.length > 0 ? validKeys : [...defaultColumnKeys];
    }

    for (const legacyKey of LEGACY_COLUMN_STORAGE_KEYS) {
      const legacyValue = window.localStorage.getItem(legacyKey);
      if (!legacyValue) {
        continue;
      }

      const parsedValue = JSON.parse(legacyValue) as string[];
      const validKeys = parsedValue.filter((key): key is ColumnKey =>
        allColumnKeys.includes(key as ColumnKey),
      );
      const migratedKeys = validKeys.filter(
        (key) => !['channelTransactionId', 'transactionMode'].includes(key),
      );
      if (migratedKeys.length > 0) {
        window.localStorage.setItem(
          COLUMN_STORAGE_KEY,
          JSON.stringify(migratedKeys),
        );
        return migratedKeys;
      }
    }
    return [...defaultColumnKeys];
  } catch {
    return [...defaultColumnKeys];
  }
}

function saveColumnKeys(keys: ColumnKey[]) {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(COLUMN_STORAGE_KEY, JSON.stringify(keys));
}

const visibleColumnKeys = ref<ColumnKey[]>(loadColumnKeys());
const draftColumnKeys = ref<ColumnKey[]>([...visibleColumnKeys.value]);
const settingsOpen = ref(false);

const allDraftChecked = computed(
  () => draftColumnKeys.value.length === allColumnKeys.length,
);
const draftIndeterminate = computed(
  () =>
    draftColumnKeys.value.length > 0 &&
    draftColumnKeys.value.length < allColumnKeys.length,
);

const columnOptions = computed(() =>
  allColumns.value.map((column) => ({
    label: String(column.title),
    value: column.key as ColumnKey,
  })),
);

const visibleColumns = computed<TableColumnsType<TransactionRecord>>(() =>
  allColumns.value.filter((column) =>
    visibleColumnKeys.value.includes(column.key as ColumnKey),
  ),
);

const tableScrollX = computed(() => {
  let totalWidth = 0;
  for (const column of visibleColumns.value) {
    const width = typeof column.width === 'number' ? column.width : 120;
    totalWidth += width;
  }
  return totalWidth;
});

const pageSizeOptions = computed(() =>
  [10, 20, 50, 100].map((size) => ({
    label: $t('data-insights.coreMetrics.table.pageSize', { size }),
    value: size,
  })),
);

const allColumns = computed<TableColumnsType<TransactionRecord>>(() => [
  {
    title: $t('data-insights.coreMetrics.table.orderId'),
    dataIndex: 'orderId',
    key: 'orderId',
    width: 172,
  },
  {
    title: $t('data-insights.coreMetrics.table.merchantOrderId'),
    dataIndex: 'merchantOrderId',
    key: 'merchantOrderId',
    width: 180,
  },
  {
    title: $t('data-insights.coreMetrics.table.paymentId'),
    dataIndex: 'paymentId',
    key: 'paymentId',
    width: 172,
  },
  {
    title: $t('data-insights.coreMetrics.table.channelTransactionId'),
    dataIndex: 'channelTransactionId',
    key: 'channelTransactionId',
    width: 170,
  },
  {
    align: 'right',
    title: $t('data-insights.coreMetrics.table.amount'),
    dataIndex: 'amount',
    key: 'amount',
    width: 128,
  },
  {
    title: $t('data-insights.coreMetrics.table.date'),
    dataIndex: 'date',
    key: 'date',
    width: 150,
  },
  {
    title: $t('data-insights.coreMetrics.table.customerId'),
    dataIndex: 'customerId',
    key: 'customerId',
    width: 145,
  },
  {
    title: $t('data-insights.coreMetrics.table.customerEmail'),
    dataIndex: 'customerEmail',
    key: 'customerEmail',
    width: 220,
  },
  {
    title: $t('data-insights.coreMetrics.table.transactionMode'),
    dataIndex: 'transactionMode',
    key: 'transactionMode',
    width: 135,
  },
  {
    title: $t('data-insights.coreMetrics.table.paymentMethod'),
    dataIndex: 'paymentMethod',
    key: 'paymentMethod',
    width: 138,
  },
  {
    title: $t('data-insights.coreMetrics.table.channel'),
    dataIndex: 'channel',
    key: 'channel',
    width: 110,
  },
  {
    title: $t('data-insights.coreMetrics.table.flag3DS'),
    dataIndex: 'flag3DS',
    key: 'flag3DS',
    width: 70,
  },
  {
    title: $t('data-insights.coreMetrics.table.retry'),
    dataIndex: 'retry',
    key: 'retry',
    width: 78,
  },
  {
    title: $t('data-insights.coreMetrics.table.ipCountry'),
    dataIndex: 'ipCountry',
    key: 'ipCountry',
    width: 96,
  },
  {
    title: $t('data-insights.coreMetrics.table.issuerRegion'),
    dataIndex: 'issuerRegion',
    key: 'issuerRegion',
    width: 115,
  },
  {
    title: $t('data-insights.coreMetrics.table.cardScheme'),
    dataIndex: 'cardScheme',
    key: 'cardScheme',
    width: 110,
  },
  {
    title: $t('data-insights.coreMetrics.table.cardLastFour'),
    dataIndex: 'cardLastFour',
    key: 'cardLastFour',
    width: 108,
  },
  {
    title: $t('data-insights.coreMetrics.table.routingStrategy'),
    dataIndex: 'routingStrategyName',
    key: 'routingStrategyName',
    width: 150,
  },
  {
    title: $t('data-insights.coreMetrics.table.productId'),
    dataIndex: 'productId',
    key: 'productId',
    width: 145,
  },
  {
    title: $t('data-insights.coreMetrics.table.priceId'),
    dataIndex: 'priceId',
    key: 'priceId',
    width: 145,
  },
  {
    title: $t('data-insights.coreMetrics.table.status'),
    dataIndex: 'paymentStatus',
    key: 'paymentStatus',
    width: 125,
  },
  {
    title: $t('data-insights.coreMetrics.table.paymentDetailStatus'),
    dataIndex: 'paymentDetailStatus',
    key: 'paymentDetailStatus',
    width: 150,
  },
  {
    title: $t('data-insights.coreMetrics.table.failureReason'),
    dataIndex: 'errorReason',
    key: 'errorReason',
    width: 210,
  },
]);

function statusColor(status: PaymentStatus) {
  const colors: Record<PaymentStatus, string> = {
    canceled: 'default',
    closed: 'default',
    created: 'default',
    disputed: 'purple',
    failed: 'error',
    nextAction: 'blue',
    partialRefunded: 'warning',
    pending: 'processing',
    refundClosed: 'default',
    refundCreated: 'processing',
    refundFailed: 'error',
    refunded: 'warning',
    refunding: 'processing',
    succeeded: 'success',
    unknown: 'default',
  };
  return colors[status];
}

function booleanLabel(value?: boolean | null) {
  if (value === true) {
    return $t('pages.common.yes');
  }
  if (value === false) {
    return $t('pages.common.no');
  }
  return '-';
}

function flag3DSLabel(value?: null | number) {
  if (value === 1) {
    return $t('pages.common.yes');
  }
  if (value === 0) {
    return $t('pages.common.no');
  }
  return '-';
}

function transactionModeLabel(value?: null | string) {
  if (!value || value === '-') {
    return '-';
  }
  if (value === 'ONETIME') {
    return $t('data-insights.coreMetrics.table.transactionModes.ONETIME');
  }
  if (value === 'SUBSCRIPTION') {
    return $t('data-insights.coreMetrics.table.transactionModes.SUBSCRIPTION');
  }
  return value;
}

function emptyPlaceholder(value: string) {
  return value === '-' ? '' : value;
}

function handleSettingsOpenChange(open: boolean) {
  settingsOpen.value = open;
  if (open) {
    draftColumnKeys.value = [...visibleColumnKeys.value];
  }
}

function toggleAllColumns() {
  draftColumnKeys.value = allDraftChecked.value ? [] : [...allColumnKeys];
}

function resetColumns() {
  draftColumnKeys.value = [...defaultColumnKeys];
}

function cancelColumns() {
  draftColumnKeys.value = [...visibleColumnKeys.value];
  settingsOpen.value = false;
}

function confirmColumns() {
  if (draftColumnKeys.value.length === 0) {
    return;
  }
  visibleColumnKeys.value = allColumnKeys.filter((key) =>
    draftColumnKeys.value.includes(key),
  );
  saveColumnKeys(visibleColumnKeys.value);
  settingsOpen.value = false;
}

function formatPaginationTotal(totalRecords: number) {
  return $t('data-insights.coreMetrics.table.paginationTotal', {
    total: totalRecords.toLocaleString(),
  });
}

function formatAmount(value: number) {
  return value.toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  });
}

function handlePageSizeChange(nextPageSize: number) {
  emit('pageChange', 1, nextPageSize);
}
</script>

<template>
  <section class="table-template">
    <div class="table-heading">
      <h2>{{ $t('data-insights.coreMetrics.table.title') }}</h2>
      <div class="table-heading-actions">
        <span>
          {{
            $t('data-insights.coreMetrics.table.records', {
              shown: rows.length.toLocaleString(),
              total: total.toLocaleString(),
            })
          }}
        </span>
        <Button
          class="export-button"
          :loading="exporting"
          size="small"
          type="primary"
          @click="emit('export')"
        >
          <template #icon>
            <span class="i-lucide-download"></span>
          </template>
          {{ $t('data-insights.coreMetrics.table.exportCsv') }}
        </Button>
        <Button
          class="icon-button"
          :loading="loading"
          size="small"
          @click="emit('refresh')"
        >
          <template #icon>
            <ReloadOutlined />
          </template>
        </Button>
        <Popover
          overlay-class-name="core-metrics-column-popover"
          placement="bottomRight"
          trigger="click"
          :open="settingsOpen"
          @open-change="handleSettingsOpenChange"
        >
          <template #content>
            <div class="column-settings">
              <Checkbox
                :checked="allDraftChecked"
                :indeterminate="draftIndeterminate"
                @change="toggleAllColumns"
              >
                {{ $t('data-insights.coreMetrics.table.columnSettings.all') }}
              </Checkbox>
              <CheckboxGroup
                v-model:value="draftColumnKeys"
                class="column-settings-list"
                :options="columnOptions"
              />
              <div class="column-settings-actions">
                <Button size="small" type="link" @click="resetColumns">
                  {{
                    $t('data-insights.coreMetrics.table.columnSettings.reset')
                  }}
                </Button>
                <Button size="small" type="link" @click="cancelColumns">
                  {{
                    $t('data-insights.coreMetrics.table.columnSettings.cancel')
                  }}
                </Button>
                <Button
                  :disabled="draftColumnKeys.length === 0"
                  size="small"
                  type="link"
                  @click="confirmColumns"
                >
                  {{
                    $t('data-insights.coreMetrics.table.columnSettings.confirm')
                  }}
                </Button>
              </div>
            </div>
          </template>
          <Button class="icon-button" size="small">
            <template #icon>
              <SettingOutlined />
            </template>
          </Button>
        </Popover>
      </div>
    </div>

    <Table
      :columns="visibleColumns"
      :data-source="rows"
      :loading="loading"
      :pagination="false"
      :row-key="(record) => record.rowKey"
      :scroll="{ x: tableScrollX }"
      size="small"
    >
      <template #bodyCell="{ column, record }">
        <template
          v-if="
            [
              'orderId',
              'merchantOrderId',
              'paymentId',
              'channelTransactionId',
              'customerId',
              'productId',
              'priceId',
            ].includes(String(column.dataIndex))
          "
        >
          <span class="order-id">
            {{ record[column.dataIndex as keyof TransactionRecord] || '-' }}
          </span>
        </template>
        <template v-else-if="column.dataIndex === 'date'">
          <span class="date-time">
            <LocalTimeTooltip :value="record.date" />
          </span>
        </template>
        <template v-else-if="column.dataIndex === 'transactionMode'">
          {{ transactionModeLabel(record.transactionMode) }}
        </template>
        <template v-else-if="column.dataIndex === 'paymentMethod'">
          <PaymentTypeDisplay
            :card-last-four="emptyPlaceholder(record.cardLastFour)"
            :card-scheme="emptyPlaceholder(record.cardScheme)"
            :payment-method-type="emptyPlaceholder(record.paymentMethod)"
          />
        </template>
        <template v-else-if="column.dataIndex === 'flag3DS'">
          {{ flag3DSLabel(record.flag3DS) }}
        </template>
        <template v-else-if="column.dataIndex === 'retry'">
          {{ booleanLabel(record.retry) }}
        </template>
        <template v-else-if="column.dataIndex === 'paymentStatus'">
          <Tag :color="statusColor(record.paymentStatus)">
            {{
              $t(
                `data-insights.coreMetrics.table.statusLabels.${record.paymentStatus}`,
              )
            }}
          </Tag>
        </template>
        <template v-else-if="column.dataIndex === 'paymentDetailStatus'">
          <Tag :color="statusColor(record.paymentDetailStatus)">
            {{
              $t(
                `data-insights.coreMetrics.table.statusLabels.${record.paymentDetailStatus}`,
              )
            }}
          </Tag>
        </template>
        <template v-else-if="column.dataIndex === 'amount'">
          <span class="amount-cell">
            <span>{{ record.currency }}</span>
            <span>{{ formatAmount(record.amount) }}</span>
          </span>
        </template>
        <template v-else-if="column.dataIndex === 'errorReason'">
          <span
            class="failure-reason-cell"
            :title="record.errorMessageZh || record.errorCode || '-'"
          >
            {{ record.errorMessageZh || record.errorCode || '-' }}
          </span>
        </template>
      </template>
    </Table>
    <div class="table-footer">
      <div class="table-footer-left">
        <span>{{ formatPaginationTotal(total) }}</span>
        <Select
          class="page-size-select"
          popup-class-name="core-metrics-page-size-dropdown"
          :options="pageSizeOptions"
          :value="pageSize"
          @change="(value) => handlePageSizeChange(Number(value))"
        />
      </div>
      <Pagination
        :current="pageNum"
        :page-size="pageSize"
        :show-size-changer="false"
        :total="total"
        @change="(nextPageNum) => emit('pageChange', nextPageNum, pageSize)"
      />
    </div>
  </section>
</template>

<style scoped>
.table-template {
  --transaction-table-font-size: 12px;

  padding: 14px;
  padding-bottom: 18px;
  font-family: inherit;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.table-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.table-heading h2 {
  margin: 0;
  color: #1d2939;
  font-family: inherit;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
}

.table-heading h2::before {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  content: '';
  vertical-align: 1px;
  background: #ff8a3d;
  border-radius: 2px;
}

.table-heading-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
}

.table-heading-actions span {
  color: #98a2b3;
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

.export-button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  height: 28px;
  padding: 0 10px;
  font-family: inherit;
  border-color: #ff8a3d;
  background: #ff8a3d;
  box-shadow: none;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  min-width: 30px;
  height: 30px;
  padding: 0 !important;
  color: #667085;
  font-family: inherit;
  line-height: 30px;
  background: #fff;
  border-color: #d0d5dd;
  border-radius: 999px !important;
  box-shadow: none;
}

.icon-button :deep(.ant-btn-icon) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
}

.icon-button:hover,
.icon-button:focus {
  color: #344054;
  background: #f8fafc;
  border-color: #98a2b3;
}

.column-settings {
  width: 280px;
  font-family: inherit;
}

.column-settings-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 8px;
  max-height: 290px;
  padding: 10px 0;
  overflow: auto;
}

.column-settings-actions {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid #eef1f4;
}

:deep(.ant-table) {
  color: #344054;
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

:deep(.ant-table-wrapper),
:deep(.ant-table-container),
:deep(.ant-table-content),
:deep(.ant-table-thead > tr > th),
:deep(.ant-table-tbody > tr > td),
:deep(.ant-pagination),
:deep(.ant-pagination-item),
:deep(.ant-pagination-item a),
:deep(.ant-pagination-prev button),
:deep(.ant-pagination-next button),
:deep(.ant-btn),
:deep(.ant-checkbox-wrapper),
:deep(.ant-select),
:deep(.ant-select-selection-item),
:deep(.ant-tag) {
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

:deep(.ant-table-thead > tr > th) {
  color: #667085;
  font-size: var(--transaction-table-font-size);
  font-weight: 700;
  line-height: inherit;
  white-space: nowrap;
  background: #f8fafc !important;
  border-bottom-color: #eef1f4 !important;
}

:deep(.ant-table-thead > tr > th),
:deep(.ant-table-tbody > tr > td) {
  padding: 8px 10px !important;
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

:deep(.ant-table-tbody > tr > td) {
  border-bottom-color: #f1f4f8;
}

:deep(.ant-table-tbody > tr > td *) {
  font-size: inherit;
}

:deep(.ant-table-measure-row) {
  height: 0 !important;
  visibility: collapse;
}

:deep(.ant-table-measure-row > td) {
  height: 0 !important;
  padding: 0 !important;
  border: 0 !important;
}

.table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 20px 0 0;
}

.table-footer-left {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: #344054;
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

.page-size-select {
  width: 108px;
}

:deep(.ant-pagination) {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

:deep(.ant-pagination-item),
:deep(.ant-pagination-prev),
:deep(.ant-pagination-next),
:deep(.ant-pagination-jump-prev),
:deep(.ant-pagination-jump-next) {
  min-width: 24px;
  height: 24px;
  margin-inline-end: 0 !important;
  line-height: 22px;
}

:deep(.ant-pagination-prev button),
:deep(.ant-pagination-next button) {
  width: 24px;
  height: 24px;
}

:deep(.ant-select-selector) {
  font-family: inherit;
  font-size: var(--transaction-table-font-size);
}

:deep(.ant-pagination-item-active) {
  border-color: #ff8a3d;
}

:deep(.ant-pagination-item-active a) {
  color: #ff6b35;
}

:deep(.ant-tag) {
  margin-inline-end: 0;
  font-size: var(--transaction-table-font-size);
  line-height: 20px;
}

.order-id {
  font-family: inherit;
  font-size: inherit;
  font-weight: inherit;
  letter-spacing: 0;
}

.amount-cell {
  display: inline-flex;
  gap: 6px;
  justify-content: flex-end;
  width: 100%;
  font-family: inherit;
  font-size: inherit;
  font-weight: inherit;
  letter-spacing: 0;
}

.date-time {
  white-space: nowrap;
}

.failure-reason-cell {
  display: -webkit-box;
  overflow: hidden;
  line-height: 1.45;
  white-space: normal;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

:global(.core-metrics-column-popover),
:global(.core-metrics-column-popover .ant-popover-inner),
:global(.core-metrics-column-popover .ant-checkbox-wrapper),
:global(.core-metrics-column-popover .ant-btn) {
  font-family: inherit;
  font-size: 12px;
}

:global(.core-metrics-page-size-dropdown) {
  width: 108px !important;
  min-width: 108px !important;
}

:global(.core-metrics-page-size-dropdown .ant-select-item) {
  min-height: 28px;
  padding: 4px 10px;
  font-family: inherit;
  font-size: 12px;
  line-height: 20px;
}

:global(.core-metrics-page-size-dropdown .ant-select-item-option-content) {
  font-size: 12px;
}
</style>

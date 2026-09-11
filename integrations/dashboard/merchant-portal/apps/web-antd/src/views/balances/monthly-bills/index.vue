<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type {
  BillingInvoiceRow,
  BillingInvoiceStatus,
  BillingSummary,
} from '#/api/system/balance/billing/model';

import { computed, onMounted, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { formatDate } from '@vben/utils';

import { DatePicker, message, Select } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  getBillingInvoiceList,
  getBillingSummary,
  retryBillingInvoicePayment,
} from '#/api/system/balance/billing';
import { ossDownload, ossInfo } from '#/api/system/oss';
import { ClearFilter } from '#/components/table';
import { formatCurrencyAmount } from '#/utils/currency';
import { downloadByData } from '#/utils/file/download';

import CardBrandBadge from './card-brand-badge.vue';
import { columns } from './data';
import InvoicePreviewModalComp from './invoice-preview-modal.vue';
import PaymentMethodsModalComp from './payment-methods-modal.vue';
import { getRetryPaymentFeedback } from './retry-payment';

interface FormValues {
  /** 月份过滤 yyyy-MM；未选 = 全部 */
  billingMonth?: string;
  status?: BillingInvoiceStatus | undefined;
}

const formValues = ref<FormValues>({
  billingMonth: undefined,
  status: undefined,
});

// computed 而非常量数组：语言切换后 label 跟随刷新
const statusOptions = computed(() => [
  { value: 0, label: $t('balance.monthlyBills.status.s0') },
  { value: 2, label: $t('balance.monthlyBills.status.s2') },
  { value: 3, label: $t('balance.monthlyBills.status.s3') },
]);

// 摘要区
const summary = ref<BillingSummary>();
let summaryRequestSequence = 0;
async function loadSummary() {
  const requestSequence = ++summaryRequestSequence;
  const result = await getBillingSummary();
  if (requestSequence === summaryRequestSequence) {
    summary.value = result;
  }
}
onMounted(loadSummary);

function summaryMoney(s: BillingSummary) {
  if (s.amount === null || !s.currency) {
    return '-';
  }
  return `${s.currency} ${formatCurrencyAmount(s.amount, s.currency)}`;
}

// 表格
const gridOptions: VxeGridProps<BillingInvoiceRow> = {
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: { pageSize: 10 },
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await getBillingInvoiceList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          billingMonth: formValues.value.billingMonth,
          status: formValues.value.status,
        });
      },
    },
  },
  rowConfig: { keyField: 'id' },
  columnConfig: { minWidth: 120 },
  align: 'left',
  showOverflow: true,
  cellConfig: { height: 56 },
};

const [BasicTable, tableApi] = useVbenVxeGrid({ gridOptions });

function handleBillingCardChange() {
  void Promise.allSettled([loadSummary(), tableApi.reload()]);
}

function handleFilterChange() {
  tableApi.reload();
}

function handleClearFilter() {
  formValues.value.billingMonth = undefined;
  formValues.value.status = undefined;
  tableApi.reload();
}

// 弹窗
const [PaymentMethodsModal, paymentModalApi] = useVbenModal({
  connectedComponent: PaymentMethodsModalComp,
});
const [InvoicePreviewModal, invoiceModalApi] = useVbenModal({
  connectedComponent: InvoicePreviewModalComp,
});

function handleManageCard() {
  paymentModalApi.open();
}

function handleView(row: BillingInvoiceRow) {
  // 后端无单条详情接口，列表行已含全部字段，直接把整行传给弹窗
  invoiceModalApi.setData({ row }).open();
}

// OSS 下载：blob 落盘 + ossInfo 取原始文件名，口径同 overview 报表下载。PDF/CSV 共用。
async function downloadOss(
  ossId: null | string | undefined,
  fallbackName: string,
) {
  if (!ossId) {
    message.info($t('balance.monthlyBills.toast.downloadFailed'));
    return;
  }
  const data = await ossDownload(ossId);
  const [fileInfo] = await ossInfo(ossId);
  downloadByData(data, fileInfo?.originalName ?? fallbackName);
}

function handleDownload(row: BillingInvoiceRow) {
  return downloadOss(row.invoicePdfOssId, `${row.invoiceNo}.pdf`);
}

const retryingInvoiceNo = ref<string>();
async function handleRetry(row: BillingInvoiceRow) {
  if (retryingInvoiceNo.value) {
    return;
  }

  retryingInvoiceNo.value = row.invoiceNo;
  try {
    const result = await retryBillingInvoicePayment(row.invoiceNo);
    const feedback = getRetryPaymentFeedback(result.status);
    message[feedback.type]($t(feedback.messageKey));
    await Promise.allSettled([loadSummary(), tableApi.reload()]);
  } catch {
    // 请求异常由 requestClient 统一展示后端消息。
  } finally {
    retryingInvoiceNo.value = undefined;
  }
}
</script>
<template>
  <div class="mt-[18px] flex flex-col">
    <!-- 摘要区：本期账单 / 计划扣款 / 扣款卡 -->
    <div
      v-if="summary"
      class="mb-4 flex flex-col overflow-hidden rounded-lg border border-[#e3e7ee] bg-white md:flex-row"
    >
      <div
        class="flex min-h-[108px] flex-1 flex-col justify-center gap-2 border-b border-[#eef1f5] p-5 md:border-b-0 md:border-r"
      >
        <div class="text-[13px] font-semibold text-[#6b7280]">
          {{ $t('balance.monthlyBills.summary.currentBill') }}
        </div>
        <div class="text-[26px] font-extrabold leading-8 text-[#111827]">
          {{ summaryMoney(summary) }}
        </div>
        <div
          v-if="summary.billingMonth"
          class="text-[13px] leading-5 text-[#6b7280]"
        >
          {{
            $t('balance.monthlyBills.summary.currentBillSub', {
              month: summary.billingMonth,
            })
          }}
        </div>
      </div>

      <div
        class="flex min-h-[108px] flex-1 flex-col justify-center gap-2 border-b border-[#eef1f5] p-5 md:border-b-0 md:border-r"
      >
        <div class="text-[13px] font-semibold text-[#6b7280]">
          {{ $t('balance.monthlyBills.summary.scheduledCharge') }}
        </div>
        <div class="text-[26px] font-extrabold leading-8 text-[#111827]">
          {{ summary.chargeDate ? formatDate(summary.chargeDate) : '-' }}
        </div>
        <div
          v-if="summary.chargeDate"
          class="text-[13px] leading-5 text-[#6b7280]"
        >
          {{
            $t('balance.monthlyBills.summary.scheduledChargeSub', {
              time: formatDate(summary.chargeDate, 'HH:mm'),
            })
          }}
        </div>
      </div>

      <div class="flex min-h-[108px] flex-1 flex-col justify-center gap-2 p-5">
        <div class="flex min-w-0 items-center justify-between gap-4">
          <div class="flex min-w-0 flex-1 flex-col gap-2">
            <div class="text-[13px] font-semibold text-[#6b7280]">
              {{ $t('balance.monthlyBills.summary.card') }}
            </div>
            <div
              v-if="summary.cardLast4"
              class="min-w-0 text-[17px] font-bold text-[#111827]"
            >
              <CardBrandBadge
                :brand="summary.cardBrand ?? ''"
                :last4="summary.cardLast4"
                responsive
              />
            </div>
            <div v-else class="text-[17px] font-bold text-[#111827]">-</div>
          </div>
          <a-button
            v-access:code="['portal:billingCard:list']"
            type="link"
            class="!shrink-0 !px-0"
            @click="handleManageCard"
          >
            {{ $t('balance.monthlyBills.summary.manageCard') }}
          </a-button>
        </div>
      </div>
    </div>

    <!-- 筛选 -->
    <div class="mb-4 flex flex-wrap items-center gap-2">
      <DatePicker
        v-model:value="formValues.billingMonth"
        picker="month"
        value-format="YYYY-MM"
        :placeholder="$t('balance.monthlyBills.filter.month')"
        allow-clear
        class="w-[200px]"
        @change="handleFilterChange"
      />
      <Select
        v-model:value="formValues.status"
        :options="statusOptions"
        :placeholder="$t('balance.monthlyBills.filter.status')"
        allow-clear
        class="w-[200px]"
        @change="handleFilterChange"
      />
      <ClearFilter @click="handleClearFilter" />
    </div>

    <!-- 账单列表 -->
    <BasicTable class="h-[calc(100vh-360px)]">
      <template #actions="{ row }">
        <div class="flex items-center gap-3">
          <a-button
            v-if="row.status === 3"
            v-access:code="['settlement:billingManagementInvoice:retry']"
            type="link"
            size="small"
            danger
            class="!px-0"
            :disabled="
              Boolean(retryingInvoiceNo) && retryingInvoiceNo !== row.invoiceNo
            "
            :loading="retryingInvoiceNo === row.invoiceNo"
            @click="handleRetry(row)"
          >
            {{ $t('balance.monthlyBills.action.retry') }}
          </a-button>
          <a-button
            type="link"
            size="small"
            class="!px-0"
            @click="handleView(row)"
          >
            {{ $t('balance.monthlyBills.action.view') }}
          </a-button>
          <a-button
            v-access:code="['system:oss:download']"
            type="link"
            size="small"
            class="!px-0"
            @click="handleDownload(row)"
          >
            {{ $t('balance.monthlyBills.action.download') }}
          </a-button>
        </div>
      </template>
    </BasicTable>

    <PaymentMethodsModal @billing-card-change="handleBillingCardChange" />
    <InvoicePreviewModal />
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

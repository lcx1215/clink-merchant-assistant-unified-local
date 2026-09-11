<script setup lang="ts">
import type { BillingInvoiceRow } from '#/api/system/balance/billing/model';

import { computed, ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';
import { formatDate } from '@vben/utils';

import { useMerchantStore } from '#/store/merchant';
import { formatCurrencyAmount } from '#/utils/currency';

import CardBrandBadge from './card-brand-badge.vue';

// 平台品牌常量，非 UI 文案
const SUPPORT_EMAIL = 'support@clinkbill.com';
const PLATFORM_NAME = 'Clink';

const merchantStore = useMerchantStore();

const invoice = ref<BillingInvoiceRow>();

const merchantName = computed(
  () => merchantStore.currentMerchant?.merchantName || '',
);

const amountText = computed(() =>
  invoice.value
    ? `${invoice.value.currency} ${formatCurrencyAmount(invoice.value.amount, invoice.value.currency)}`
    : '',
);

const statusText = computed(() =>
  invoice.value
    ? $t(`balance.monthlyBills.status.s${invoice.value.status}`)
    : '',
);

const [BasicModal, modalApi] = useVbenModal({
  fullscreenButton: false,
  showConfirmButton: false,
  cancelText: $t('balance.monthlyBills.payment.cancel'),
  onOpenChange: (isOpen) => {
    if (!isOpen) {
      return;
    }
    // 无详情接口，直接用父级传入的整行数据渲染
    const { row } = modalApi.getData<{ row: BillingInvoiceRow }>() ?? {};
    invoice.value = row;
  },
  onClosed() {
    invoice.value = undefined;
  },
});
</script>

<template>
  <BasicModal
    class="w-[760px]"
    :title="$t('balance.monthlyBills.invoice.title')"
  >
    <div v-if="invoice" class="mx-auto max-w-[680px] rounded bg-white p-10">
      <!-- 顶部品牌 + 发票号 -->
      <div class="mb-8 flex justify-between gap-6">
        <div class="text-2xl font-extrabold text-[#101828]">
          {{ PLATFORM_NAME }}
        </div>
        <div class="text-right leading-6 text-[#5c6678]">
          <div>
            {{
              $t('balance.monthlyBills.invoice.ref', { id: invoice.invoiceNo })
            }}
          </div>
          <div>{{ merchantName }}</div>
        </div>
      </div>

      <h1 class="mb-2 text-2xl text-[#101828]">
        {{ $t('balance.monthlyBills.invoice.heading') }}
      </h1>
      <p class="mb-6 leading-6 text-[#5c6678]">
        {{ $t('balance.monthlyBills.invoice.intro') }}
      </p>

      <!-- 金额卡片 -->
      <div
        class="mb-6 grid grid-cols-2 gap-5 rounded-lg border border-[#e3e8f0] bg-[#f8fafc] p-5"
      >
        <div>
          <div
            class="text-xs font-semibold uppercase tracking-wide text-[#667085]"
          >
            {{ $t('balance.monthlyBills.invoice.amount') }}
          </div>
          <div class="mt-1.5 text-2xl font-extrabold text-[#101828]">
            {{ amountText }}
          </div>
        </div>
        <div>
          <div
            class="text-xs font-semibold uppercase tracking-wide text-[#667085]"
          >
            {{ $t('balance.monthlyBills.invoice.chargeDate') }}
          </div>
          <div class="mt-1.5 text-2xl font-extrabold text-[#101828]">
            {{ formatDate(invoice.chargeDate) }}
          </div>
        </div>
      </div>

      <!-- 明细表 -->
      <table
        class="w-full overflow-hidden rounded-lg border border-[#e3e8f0] text-sm"
      >
        <tbody>
          <tr class="border-b border-[#edf1f7]">
            <td class="p-3">
              {{ $t('balance.monthlyBills.invoice.period') }}
            </td>
            <td class="p-3 text-right">
              {{ formatDate(invoice.billingPeriodStart) }} ~
              {{ formatDate(invoice.billingPeriodEnd) }}
            </td>
          </tr>
          <tr class="border-b border-[#edf1f7]">
            <td class="p-3">
              {{ $t('balance.monthlyBills.invoice.cardOnFile') }}
            </td>
            <td class="p-3 text-right">
              <div class="inline-flex items-center justify-end gap-2">
                <CardBrandBadge :brand="invoice.cardBrand" />
                <span>**** {{ invoice.cardLast4 }}</span>
              </div>
            </td>
          </tr>
          <tr class="border-b border-[#edf1f7]">
            <td class="p-3">
              {{ $t('balance.monthlyBills.invoice.status') }}
            </td>
            <td class="p-3 text-right">{{ statusText }}</td>
          </tr>
          <tr class="border-b border-[#edf1f7]">
            <td class="p-3">
              {{ $t('balance.monthlyBills.invoice.managementFee') }}
            </td>
            <td class="p-3 text-right">{{ amountText }}</td>
          </tr>
          <tr class="bg-[#fbfcfe] font-extrabold">
            <td class="p-3">
              {{ $t('balance.monthlyBills.invoice.totalScheduled') }}
            </td>
            <td class="p-3 text-right">{{ amountText }}</td>
          </tr>
        </tbody>
      </table>

      <p class="mt-5 text-[13px] leading-5 text-[#667085]">
        {{ $t('balance.monthlyBills.invoice.note', { email: SUPPORT_EMAIL }) }}
      </p>
    </div>
  </BasicModal>
</template>

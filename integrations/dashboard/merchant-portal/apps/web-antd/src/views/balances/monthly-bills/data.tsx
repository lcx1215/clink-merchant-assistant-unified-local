import type { VxeColumnGetter } from '#/adapter/vxe-table';
import type {
  BillingInvoiceRow,
  BillingInvoiceStatus,
} from '#/api/system/balance/billing/model';

import { $t } from '@vben/locales';
import { formatDate } from '@vben/utils';

import { Tag } from 'ant-design-vue';

import { formatCurrencyAmount } from '#/utils/currency';

import CardBrandBadge from './card-brand-badge.vue';

/** 状态(int) → Tag 配色：0 待扣款蓝 / 2 已支付绿 / 3 扣款失败红 */
const STATUS_COLOR: Record<BillingInvoiceStatus, string> = {
  0: 'blue',
  2: 'green',
  3: 'red',
};

function moneyText(amount: number, currency: string) {
  return `${currency} ${formatCurrencyAmount(amount, currency)}`;
}

export const columns: VxeColumnGetter = () => [
  {
    title: $t('balance.monthlyBills.column.invoice'),
    field: 'invoiceNo',
    minWidth: 160,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <span class="text-[#111827]">{row.invoiceNo}</span>
      ),
    },
  },
  {
    title: $t('balance.monthlyBills.column.period'),
    field: 'billingPeriodStart',
    minWidth: 200,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <span class="text-[#374151]">
          {formatDate(row.billingPeriodStart)} ~{' '}
          {formatDate(row.billingPeriodEnd)}
        </span>
      ),
    },
  },
  {
    title: $t('balance.monthlyBills.column.amount'),
    field: 'amount',
    minWidth: 120,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <span class="text-[#111827]">
          {moneyText(row.amount, row.currency)}
        </span>
      ),
    },
  },
  {
    title: $t('balance.monthlyBills.column.card'),
    field: 'cardLast4',
    width: 160,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <CardBrandBadge
          brand={row.cardBrand}
          last4={row.cardLast4}
          showBrand={false}
        />
      ),
    },
  },
  {
    title: $t('balance.monthlyBills.column.chargeDate'),
    field: 'chargeDate',
    minWidth: 120,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <span>{formatDate(row.chargeDate)}</span>
      ),
    },
  },
  {
    title: $t('balance.monthlyBills.column.status'),
    field: 'status',
    minWidth: 110,
    slots: {
      default: ({ row }: { row: BillingInvoiceRow }) => (
        <Tag class="mr-0" color={STATUS_COLOR[row.status]}>
          {$t(`balance.monthlyBills.status.s${row.status}`)}
        </Tag>
      ),
    },
  },
  {
    title: $t('pages.common.action'),
    field: 'actions',
    width: 'auto',
    fixed: 'right',
    slots: { default: 'actions' },
  },
];

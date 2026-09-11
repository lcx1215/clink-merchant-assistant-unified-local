import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { formatCurrencyAmount } from '#/utils/currency';

export const columns: VxeColumnGetter = () => [
  {
    field: 'beginDay',
    title: $t('balance.startDate'),
  },
  {
    field: 'endDay',
    title: $t('balance.endDate'),
  },
  {
    field: 'grossPayment',
    title: $t('balance.grossPayment'),
    slots: {
      default: ({ row }) => {
        return `${formatCurrencyAmount(row.grossPayment, row.currency) || '-'} ${row.currency || '-'}`;
      },
    },
  },
  {
    field: 'Gross Refund',
    title: $t('balance.grossRefund'),
    slots: {
      default: ({ row }) => {
        return `${formatCurrencyAmount(row.grossRefund, row.currency) || '-'} ${row.currency || '-'}`;
      },
    },
  },
  {
    field: 'action',
    title: $t('pages.common.action'),
    slots: {
      default: 'action',
    },
  },
];

export const drawerSchema: FormSchemaGetter = () => [
  {
    fieldName: 'amount',
    component: 'Input',
    label: $t('balance.amount'),
    rules: 'required',
  },
  {
    fieldName: 'bank',
    label: $t('balance.bankAccount'),
    component: 'Select',
    componentProps: {
      options: [],
      getPopupContainer,
    },
    rules: 'selectRequired',
  },
  {
    fieldName: 'Description',
    component: 'Textarea',
    label: $t('balance.description'),
    componentProps: {
      rows: 4,
    },
  },
];

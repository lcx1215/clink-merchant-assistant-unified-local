import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';

export const columns: VxeColumnGetter = () => [
  {
    field: 'amount',
    title: $t('balance.amount'),
    formatter: ({ row }) =>
      `${formatCurrencyAmount(row.amount, row.amountCurrency) ?? '-'} ${row.amountCurrency}`,
  },
  // {
  //   field: 'reserved',
  //   title: $t('balance.reserved'),
  //   formatter: ({ row }) => `${row.reserved ?? '-'} ${row.totalCurrency}`,
  // },
  {
    field: 'fees',
    title: $t('balance.fees'),
    formatter: ({ row }) =>
      `${formatCurrencyAmount(row.fees, row.totalCurrency)} ${row.totalCurrency}`,
  },
  {
    field: 'net',
    title: $t('balance.total'),
    formatter: ({ row }) =>
      `${formatCurrencyAmount(row.net, row.totalCurrency)} ${row.totalCurrency}`,
  },
  {
    field: 'type',
    title: $t('balance.type'),
  },
  {
    field: 'created',
    title: $t('balance.createDate'),
    slots: {
      default: ({ row }) => {
        return (
          <LocalTimeTooltip
            // popoverProps={{ placement: 'right' }}
            value={row.created}
          />
        );
      },
    },
  },
  {
    field: 'availableOn',
    title: $t('balance.available'),
    formatter: ({ cellValue }) => cellValue || '-',
  },
  {
    field: 'description',
    title: $t('balance.description'),
    formatter: ({ cellValue }) => cellValue || '-',
  },
];

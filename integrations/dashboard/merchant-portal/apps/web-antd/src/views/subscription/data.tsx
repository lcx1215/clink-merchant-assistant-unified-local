import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import StripeTip from '#/components/migration/stripe-tip.vue';
import { renderDict } from '#/utils/render';

export const columns: VxeColumnGetter = () => [
  {
    title: $t('subscriptions.id'),
    field: 'subscriptionId',
    minWidth: 190,
    slots: {
      default: ({ row }) => {
        return (
          <div class="flex items-center gap-1 font-mono">
            {row.subscriptionId}
            {row.mirroring && <StripeTip />}
          </div>
        );
      },
    },
  },
  {
    title: $t('subscriptions.customerId'),
    field: 'customerId',
    minWidth: 190,
  },
  {
    title: $t('subscriptions.customerEmail'),
    field: 'customerInfoVo.email',
    minWidth: 160,
  },
  {
    title: $t('pages.common.status'),
    field: 'status',
    slots: {
      default: ({ row }) => {
        return renderDict(row.status, DictEnum.clink_subscription_status);
      },
    },
    width: 170,
  },
  {
    title: $t('subscriptions.details.subExpirationDate'),
    field: 'cancelAtPeriodEnd',
    slots: {
      default: ({ row }) => {
        const dateTime = row.currentPeriodEnd || row.trialEnd;
        return (
          <LocalTimeTooltip
            // popoverProps={{ placement: 'right' }}
            value={dateTime}
          />
        );
      },
    },
    minWidth: 180,
  },
  {
    title: $t('subscriptions.customerName'),
    field: 'customerInfoVo.name',
    minWidth: 160,
  },
  {
    title: $t('subscriptions.invoice'),
    field: 'billing',
    slots: {
      default: ({ row }) => {
        return renderDict(
          row.billing,
          DictEnum.clink_subscription_billing_method,
        );
      },
    },
    minWidth: 120,
  },
  {
    title: $t('subscriptions.product'),
    field: 'productName',
    minWidth: 160,
  },
  {
    title: $t('subscriptions.avgMonthLyPrice'),
    field: 'averageMonthAmount',
    minWidth: 200,
  },
  {
    title: $t('subscriptions.avgYearLyPrice'),
    field: 'averageYearAmount',
    minWidth: 200,
  },
  // {
  //   title: '取消时间',
  //   field: 'cancelAtPeriodEnd',
  // },
  // {
  //   title: '取消原因',
  //   field: 'remark',
  // },
  {
    title: $t('subscriptions.createDate'),
    field: 'createTime',
    minWidth: 180,
    slots: {
      default: ({ row }) => {
        return (
          <LocalTimeTooltip
            popoverProps={{ placement: 'right' }}
            value={row.createTime}
          />
        );
      },
    },
  },
];

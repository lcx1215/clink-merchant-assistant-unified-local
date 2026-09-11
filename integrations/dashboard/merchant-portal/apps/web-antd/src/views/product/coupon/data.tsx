import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import StripeTip from '#/components/migration/stripe-tip.vue';
import { renderDict } from '#/utils/render';

export const columns: VxeColumnGetter = () => [
  {
    title: $t('product.coupon.name'),
    field: 'couponName',
    slots: {
      default: ({ row }) => {
        return (
          <div class="flex flex-wrap items-center">
            <span>{row.couponName}</span>
            {row.mirroring && <StripeTip />}
          </div>
        );
      },
    },
  },
  {
    title: $t('product.coupon.terms'),
    field: 'terms',
  },
  {
    title: $t('product.coupon.exchange'),
    field: 'exchange',
    slots: {
      default: ({ row }) => {
        const { redeemedCount, maxRedemptionCount } = row;
        // 为0 无限制兑换  只显示兑换数量
        if ((maxRedemptionCount ?? 0) === 0) {
          return <span class={'font-mono'}>{redeemedCount}</span>;
        }

        return (
          <span class={'font-mono'}>
            {redeemedCount} / {maxRedemptionCount}
          </span>
        );
      },
    },
  },
  {
    title: $t('product.coupon.duration'),
    field: 'durationType',
    slots: {
      default: ({ row }) => {
        return renderDict(row.durationType, DictEnum.coupon_duration_type);
      },
    },
  },
  {
    title: $t('product.coupon.validityPeriod'),
    field: 'validity',
    slots: {
      default: ({ row }) => {
        const { validPeriodEnd } = row;
        if (!validPeriodEnd) {
          return '-';
        }
        return <LocalTimeTooltip value={validPeriodEnd} />;
      },
    },
  },
];

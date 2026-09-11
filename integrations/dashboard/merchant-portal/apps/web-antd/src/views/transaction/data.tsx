import type { Ref } from 'vue';

import type { VxeGridProps } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import { getCountry } from '#/utils/country';
import { formatCurrencyAmount } from '#/utils/currency';
import { renderDict } from '#/utils/render';

interface ColumnsCtx {
  // 复制文本
  onCopy: (text: string) => void;
  channelOptions?: Ref<Array<{ label: string; value: string }>>;
}

type ColumnsType = (ctx: ColumnsCtx) => VxeGridProps['columns'];

/**
 * 公共的复制文字
 * @param value 要复制的文字
 * @param copyFunc 复制函数
 * @returns node
 */
function renderCopyText(value: string, copyFunc: (text: string) => void) {
  return (
    <span
      class={'hover:underline'}
      onClick={(e) => {
        e.stopPropagation();
        copyFunc(value);
      }}
      style={{ fontFamily: 'monospace', fontSize: '14px' }}
    >
      {value}
    </span>
  );
}

export const columns: ColumnsType = ({ onCopy }) => [
  {
    title: $t('transaction.amount'),
    field: 'cashAmount',
    headerAlign: 'center',
    slots: {
      default: ({ row }) => {
        return (
          <div class="flex items-center justify-end gap-2 font-mono">
            <div>
              {formatCurrencyAmount(row.cashAmount, row.paymentCurrency)}
            </div>
            <div class="opacity-60">{row.paymentCurrency}</div>
          </div>
        );
      },
    },
    width: 'auto',
    minWidth: 'auto',
    maxWidth: 'auto',
  },
  {
    title: $t('transaction.merchantName'),
    field: 'merchantName',
    minWidth: 160,
  },
  {
    title: $t('transaction.orderId'),
    field: 'orderId',
    minWidth: 200,
    slots: {
      default: ({ row }) => renderCopyText(row.orderId, onCopy),
    },
  },
  {
    title: $t('transaction.merchantOrderId'),
    field: 'merchantOrderId',
    minWidth: 160,
    slots: {
      default: ({ row }) => {
        if (!row.merchantOrderId) {
          return '-';
        }
        return renderCopyText(row.merchantOrderId, onCopy);
      },
    },
  },
  {
    title: $t('transaction.pedId'),
    field: 'paymentExecutionDetailId',
    minWidth: 200,
    // 全托/半托均默认展示;无值兜底 '-'
    slots: {
      default: ({ row }) => {
        if (!row.paymentExecutionDetailId) {
          return '-';
        }
        return renderCopyText(row.paymentExecutionDetailId, onCopy);
      },
    },
  },
  {
    title: $t('transaction.channelTransactionId'),
    field: 'channelTransactionId',
    minWidth: 200,
    // 全托/半托均默认展示;无值兜底 '-'
    slots: {
      default: ({ row }) => {
        if (!row.channelTransactionId) {
          return '-';
        }
        return renderCopyText(row.channelTransactionId, onCopy);
      },
    },
  },
  {
    title: $t('transaction.customerId'),
    field: 'customerId',
    minWidth: 160,
    visible: false,
    slots: {
      default: ({ row }) => {
        if (!row.customerId) {
          return '-';
        }
        return renderCopyText(row.customerId, onCopy);
      },
    },
  },
  {
    title: $t('transaction.piId'),
    field: 'paymentInstrumentId',
    formatter: ({ cellValue }) => cellValue || '-',
    minWidth: 160,
    visible: false,
  },
  {
    title: $t('transaction.customerEmail'),
    field: 'customerInfoVo.email',
    minWidth: 260,
    slots: {
      default: ({ row }) => {
        if (!row?.customerInfoVo?.email) {
          return '-';
        }
        return renderCopyText(row.customerInfoVo.email, onCopy);
      },
    },
  },
  {
    title: $t('transaction.paymentType'),
    field: 'paymentMethodType',
    minWidth: 160,
    slots: {
      default: 'paymentMethodType',
    },
  },
  {
    title: $t('transaction.priceType'),
    field: 'oneTimeOrder',
    minWidth: 120,
    visible: false,
    formatter: ({ cellValue }) => {
      if (cellValue === true) return $t('transaction.priceTypeOptions.ONETIME');
      if (cellValue === false)
        return $t('transaction.priceTypeOptions.SUBSCRIPTION');
      return '-';
    },
  },
  {
    title: $t('transaction.channel'),
    field: 'channelAlias',
    minWidth: 140,
    formatter: ({ row }) => row.channelAlias || '-',
  },
  {
    title: $t('transaction.flag3DS'),
    field: 'flag3DS',
    minWidth: 100,
    visible: false,
    formatter: ({ row }) => {
      const flag =
        row?.orderExtra?.paymentExecutionDetailInfoList?.[0]?.flag3DS;
      if (flag === 1) return $t('pages.common.yes');
      if (flag === 0) return $t('pages.common.no');
      return '-';
    },
  },
  {
    title: $t('transaction.isRetry'),
    field: 'isRetry',
    minWidth: 100,
    visible: false,
    formatter: ({ cellValue }) => {
      if (cellValue === true) return $t('pages.common.yes');
      if (cellValue === false) return $t('pages.common.no');
      return '-';
    },
  },
  {
    title: $t('transaction.ipCountry'),
    field: 'ipCountry',
    minWidth: 140,
    visible: false,
    formatter: ({ cellValue }) => (cellValue ? getCountry(cellValue) : '-'),
  },
  {
    title: $t('transaction.issuerRegion'),
    field: 'issuerRegion',
    minWidth: 140,
    visible: false,
    formatter: ({ cellValue }) => (cellValue ? getCountry(cellValue) : '-'),
  },
  {
    title: $t('transaction.routingStrategy'),
    field: 'routingStrategyName',
    minWidth: 160,
    visible: false,
    slots: {
      default: ({ row }) => row.routingStrategyName ?? '-',
    },
  },
  {
    title: $t('pages.common.status'),
    field: 'status',
    slots: {
      default: ({ row }) => {
        return renderDict(row.status, DictEnum.clink_order_status);
      },
    },
    width: 140,
  },
  {
    title: $t('transaction.createTime'),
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

export const statusOptions = [
  { label: '全部', value: undefined },
  { label: '成功', value: 1 },
  { label: '失败', value: 2 },
  { label: '退款', value: 3 },
  { label: '拒付', value: 4 },
];

export const amountConditionOptions = [
  { label: '大于', value: 'gt' },
  { label: '小于', value: 'ge' },
  { label: '等于', value: 'eq' },
];

export const paymentCurrencyOptions = [
  { label: '人民币', value: 'cny' },
  { label: '美元', value: 'usd' },
  { label: '欧元', value: 'eur' },
  { label: '港元', value: 'hkd' },
  { label: '泰铢', value: 'thb' },
  { label: '新台币', value: 'twd' },
  { label: '林吉特', value: 'lkr' },
  { label: '加币', value: 'jpy' },
  { label: '卢布', value: 'rub' },
];

export const paymentMethodTypeOptions = [{ label: '银行卡', value: 'yhk' }];

export const FILTER_TO_COLUMN_MAP: Record<string, string> = {
  priceType: 'oneTimeOrder',
  paymentMethodSet: 'paymentMethodType',
  channelCodeSet: 'channelAlias',
  flag3DS: 'flag3DS',
  isRetry: 'isRetry',
  ipCountrySet: 'ipCountry',
  issuerCountrySet: 'issuerRegion',
  routingStrategyIdSet: 'routingStrategyName',
  paymentCurrencySet: 'cashAmount',
};

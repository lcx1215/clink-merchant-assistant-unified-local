import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { getPopupContainer } from '@vben/utils';

import { Tag } from 'ant-design-vue';
import dayjs from 'dayjs';

import { z } from '#/adapter/form';
import { currencyOptions as ProductCurrencyOptions } from '#/views/product/currency';

const currencyOptions = [
  { label: 'US Dollar', value: 'USD' }, // 美元 - 全球主要储备货币
  { label: 'Euro', value: 'EUR' }, // 欧元 - 欧盟区
  { label: 'Japanese Yen', value: 'JPY' }, // 日元 - 亚洲基准货币
  { label: 'British Pound', value: 'GBP' }, // 英镑 - 伦敦金融中心
  { label: 'Australian Dollar', value: 'AUD' }, // 澳元 - 大宗商品计价
  { label: 'Canadian Dollar', value: 'CAD' }, // 加元 - 能源货币
  { label: 'Chinese Yuan', value: 'CNY' }, // 人民币 - 跨境支付系统(CIPS)
  { label: 'Hong Kong Dollar', value: 'HKD' }, // 港币 - 亚洲离岸结算
  { label: 'Singapore Dollar', value: 'SGD' }, // 新加坡元 - 东南亚贸易枢纽
  { label: 'South Korean Won', value: 'KRW' }, // 韩元 - 科技产业贸易
  { label: 'Brazilian Real', value: 'BRL' }, // 巴西雷亚尔 -
  { label: 'UAE Dirham', value: 'AED' }, // 阿联酋迪拉姆 - 中东石油贸易
  { label: 'Indian Rupee', value: 'INR' }, // 印度卢比 -
];

export function renderCurrencyLabel(currencyValue: string) {
  return (
    currencyOptions.find((item) => item.value === currencyValue)?.label ??
    currencyValue
  );
}

/**
 * 时间戳转时间
 * 可能存在10位时间戳 13位时间戳
 * @param time time
 * @returns 格式化
 */
export function transformLastUpdateTime(time: string) {
  if (time.length > 10) {
    return dayjs(time).format('YYYY-MM-DD HH:mm:ss');
  }
  // 秒级时间戳
  return dayjs.unix(Number(time)).format('YYYY-MM-DD HH:mm:ss');
}

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'exchangeRateConfigId',
    label: 'ID',
  },
  {
    component: 'Input',
    fieldName: 'ownerId',
    label: 'MerchantID',
  },
  {
    label: 'Type',
    fieldName: 'type',
    component: 'Select',
    componentProps: {
      options: typeOptions,
      getPopupContainer,
    },
  },
  {
    label: 'Source',
    fieldName: 'source',
    component: 'Select',
    componentProps: {
      options: sourceOptions,
      getPopupContainer,
    },
  },
  {
    label: 'Status',
    fieldName: 'status',
    component: 'Select',
    componentProps: {
      options: statusOptions,
      getPopupContainer,
    },
  },
];

const typeOptions = [
  { label: '平台汇率', value: 'platform', color: 'processing' },
  { label: '商户汇率', value: 'merchant', color: 'success' },
];

const sourceOptions = [
  { label: '支付场景', value: 'payment', color: 'processing' },
  { label: '交易结算场景', value: 'txnSettlement', color: 'success' },
  { label: '退款结算', value: 'refundSettlement', color: 'warning' },
];

const statusOptions = [
  { label: '启用', value: '0', color: 'success' },
  { label: '停用', value: '1', color: 'error' },
  { label: '过期', value: '2', color: 'error' },
];

export const columns: VxeGridProps['columns'] = [
  {
    title: 'ID',
    field: 'exchangeRateConfigId',
    minWidth: 160,
  },
  {
    title: 'Merchant ID',
    field: 'ownerId',
    minWidth: 160,
  },
  {
    title: 'Type',
    field: 'type',
    slots: {
      default: ({ row }) => {
        const found = typeOptions.find((item) => item.value === row.type);
        return (
          <Tag color={found?.color ?? 'default'}>
            {found?.label ?? row.type}
          </Tag>
        );
      },
    },
    width: 120,
  },
  {
    title: 'Source',
    field: 'source',
    slots: {
      default: ({ row }) => {
        const found = sourceOptions.find((item) => item.value === row.source);
        return (
          <Tag color={found?.color ?? 'default'}>
            {found?.label ?? row.source}
          </Tag>
        );
      },
    },
    width: 120,
  },
  {
    title: 'Base',
    field: 'base',
    minWidth: 130,
    slots: {
      default: ({ row }) => {
        const base = row.base ?? 'ALL';
        const color = base === 'ALL' ? 'default' : 'blue';
        return <Tag color={color}>{base}</Tag>;
      },
    },
  },
  {
    title: 'Point',
    field: 'point',
    width: 100,
  },
  {
    title: 'Start Time',
    field: 'startTime',
    width: 200,
  },
  {
    title: 'End Time',
    field: 'endTime',
    width: 200,
  },
  {
    title: 'Create Time',
    field: 'createTime',
    width: 200,
  },
  {
    title: 'Status',
    field: 'status',
    slots: {
      default: ({ row }) => {
        const found = statusOptions.find((item) => item.value === row.status);
        return (
          <Tag color={found?.color ?? 'default'}>
            {found?.label ?? row.status}
          </Tag>
        );
      },
    },
    width: 100,
  },
  {
    title: 'Remark',
    field: 'remark',
    minWidth: 200,
  },
  {
    title: 'Actions',
    field: 'action',
    fixed: 'right',
    slots: {
      default: 'action',
    },
    width: 'auto',
  },
];

export const modalSchema: FormSchemaGetter = () => [
  {
    label: 'Type',
    fieldName: 'type',
    component: 'Select',
    componentProps: {
      options: typeOptions,
      getPopupContainer,
    },
    rules: 'selectRequired',
  },
  {
    label: 'Merchant',
    fieldName: 'ownerId',
    component: 'Select',
    componentProps: {
      options: [],
      getPopupContainer,
    },
    rules: 'selectRequired',
    dependencies: {
      if: (model) => model?.type === 'merchant',
      triggerFields: ['type'],
    },
  },
  {
    label: 'Source',
    fieldName: 'source',
    component: 'Select',
    componentProps: {
      options: sourceOptions.filter((item) => item.value !== 'api'),
      getPopupContainer,
    },
    rules: 'selectRequired',
  },
  {
    label: 'Currency',
    fieldName: 'base',
    component: 'Select',
    componentProps: {
      options: ProductCurrencyOptions,
    },
  },
  {
    label: 'Point',
    fieldName: 'point',
    component: 'Input',
    componentProps: {
      min: 0,
    },
    rules: z
      .string()
      .regex(/^(?:[2-9]|[1-9]\d{1,3})$/, '请输入正确的值, 1 < point < 10000'),
  },
  {
    label: 'Remark',
    fieldName: 'remark',
    component: 'Textarea',
    componentProps: {
      rows: 4,
    },
  },
];

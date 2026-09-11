import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { getPopupContainer } from '@vben/utils';

import { Tag } from 'ant-design-vue';
import dayjs from 'dayjs';

import { z } from '#/adapter/form';

import { currencyOptions } from '#/views/product/currency';

export function renderCurrencyLabel(currencyValue: string) {
  return (
    currencyOptions.find((item) => item.value === currencyValue)?.label ??
    currencyValue
  );
}

export const dataSourceOptions = [
  'payment',
  'exchangeRateApi',
  'txnSettlement',
  'refundSettlement',
].map((item) => ({ label: item, value: item }));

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
    fieldName: 'exchangeRateId',
    label: 'ID',
  },
  {
    component: 'Select',
    fieldName: 'base',
    label: 'Base Currency',
    componentProps: {
      options: currencyOptions,
    },
  },
  {
    component: 'Select',
    fieldName: 'target',
    label: 'Target Currency',
    componentProps: {
      options: currencyOptions,
    },
  },
  {
    component: 'RangePicker',
    fieldName: 'createTime',
    label: 'Create Time',
  },
  {
    component: 'DatePicker',
    fieldName: 'effectiveTime',
    label: 'Effective Time',
    componentProps: {
      format: 'YYYY-MM-DD',
      valueFormat: 'YYYY-MM-DD',
    },
  },
  {
    component: 'Select',
    fieldName: 'source',
    label: 'Datasource',
    componentProps: {
      options: dataSourceOptions,
    },
  },
];

const validType = (from: string) =>
  z
    .string({ message: 'Please select currency type' })
    .refine(
      (current) => current !== from,
      'The currency types cannot be consistent.',
    );

export const columns: VxeGridProps['columns'] = [
  {
    title: 'ID',
    field: 'exchangeRateId',
    minWidth: 150,
  },
  {
    title: 'Base Currency',
    field: 'base',
    minWidth: 150,
    slots: {
      default: ({ row }) => {
        return <Tag>{renderCurrencyLabel(row.base)}</Tag>;
      },
    },
  },
  {
    title: 'Target Currency',
    field: 'target',
    minWidth: 150,
    slots: {
      default: ({ row }) => {
        return <Tag>{renderCurrencyLabel(row.target)}</Tag>;
      },
    },
  },
  {
    title: 'Rate',
    field: 'rate',
    minWidth: 150,
  },
  {
    // title: 'Valid From',
    title: 'Start Time',
    field: 'startTime',
    minWidth: 150,
    formatter: ({ cellValue }) => cellValue ?? '-',
  },
  {
    // title: 'Valid To',
    title: 'End Time',
    field: 'endTime',
    minWidth: 150,
    formatter: ({ cellValue }) => cellValue ?? '-',
  },
  {
    title: 'Datasource',
    field: 'source',
    minWidth: 150,
    slots: {
      default: ({ row }) => {
        return <Tag>{row.source}</Tag>;
      },
    },
  },
  {
    title: 'OwnerId',
    field: 'ownerId',
    minWidth: 150
  },
  {
    title: 'LastUpdate',
    field: 'lastUpdate',
    minWidth: 150,
    formatter: ({ cellValue }) => transformLastUpdateTime(cellValue),
  },
  {
    title: 'CreateBy',
    field: 'createBy',
    minWidth: 150,
  },
  {
    title: 'CreateTime',
    field: 'createTime',
    minWidth: 150,
  },
];

export const modalSchema: FormSchemaGetter = () => [
  {
    component: 'Select',
    fieldName: 'base',
    label: 'Base Currency',
    componentProps: {
      options: currencyOptions,
      getPopupContainer,
    },
    dependencies: {
      triggerFields: ['source', 'target'],
      rules: (form) => validType(form?.target),
    },
  },
  {
    component: 'Select',
    fieldName: 'target',
    label: 'Target Currency',
    rules: 'required',
    componentProps: {
      options: currencyOptions,
      getPopupContainer,
    },
    dependencies: {
      triggerFields: ['source', 'target'],
      rules: (form) => validType(form?.source),
    },
  },
  {
    component: 'Input',
    fieldName: 'rate',
    label: 'Rate',
    rules: 'required',
  },
  {
    component: 'DatePicker',
    fieldName: 'startTime',
    label: 'Valid From',
    rules: 'selectRequired',
    componentProps: {
      format: 'YYYY-MM-DD HH:mm:ss',
      valueFormat: 'YYYY-MM-DD HH:mm:ss',
      showTime: true,
    },
    defaultValue: dayjs().format('YYYY-MM-DD HH:mm:ss'),
  },
  {
    component: 'DatePicker',
    fieldName: 'endTime',
    label: 'Valid To',
    componentProps: {
      format: 'YYYY-MM-DD HH:mm:ss',
      valueFormat: 'YYYY-MM-DD HH:mm:ss',
      showTime: true,
    },
    dependencies: {
      triggerFields: ['startTime'],
      rules: (form) =>
        z
          .string()
          .refine((endTime) => {
            if (form?.startTime && endTime) {
              return dayjs(endTime).isAfter(dayjs(form?.startTime));
            }
          }, 'endTime must be after startTime')
          .optional()
          .or(z.literal(null)),
    },
  },
];

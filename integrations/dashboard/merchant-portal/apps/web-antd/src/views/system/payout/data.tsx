import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { z } from '#/adapter/form';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { renderDict } from '#/utils/render';
import { BankView } from '#/views/balances/components';

import { renderDakuanColumn } from './components/dakuan';

export const querySchema: FormSchemaGetter = () => [
  {
    fieldName: 'payoutAmount',
    label: $t('balance.payout.amount'),
    component: 'InputNumber',
    componentProps: {
      allowClear: true,
    },
  },
  {
    fieldName: 'payoutStatus',
    label: $t('balance.payout.status'),
    component: 'Select',
    componentProps: {
      options: getDictOptions(DictEnum.payout_order_status, true),
      showSearch: true,
    },
  },
  {
    fieldName: 'merchantId',
    label: $t('balance.payout.merchantId'),
    component: 'Input',
  },
  {
    fieldName: 'merchantName',
    label: $t('balance.payout.merchantName'),
    component: 'Input',
  },
  {
    fieldName: 'date',
    label: $t('balance.payout.date'),
    component: 'RangePicker',
  },
];

export const columns: () => VxeGridProps['columns'] = () => [
  {
    type: 'expand',
    width: 60,
    slots: { content: 'expand_content' },
  },
  {
    title: $t('balance.payout.merchantId'),
    field: 'merchantId',
  },
  {
    title: $t('settings.merchant.name'),
    field: 'merchantName',
  },
  {
    title: $t('balance.created'),
    field: 'createTime',
  },
  {
    title: 'Payout ID',
    field: 'payoutId',
  },
  {
    title: $t('balance.amount'),
    field: 'amount',
    slots: {
      default: ({ row }) => {
        return (
          <span class={'font-semibold'}>
            {formatCurrencyAmount(row.payoutAmount, row.currency)}{' '}
            {row.currency}
          </span>
        );
      },
    },
  },
  {
    title: $t('balance.transferCurrency'),
    field: 'transferCurrency',
  },
  {
    title: $t('balance.description'),
    field: 'desc',
  },
  {
    title: $t('balance.payout.paymentInfo'),
    field: 'channelBank',
    slots: {
      default: ({ row }) => {
        return renderDakuanColumn(row, true);
      },
    },
    minWidth: 260,
  },
  {
    title: $t('balance.payoutAccount'),
    field: 'account',
    slots: {
      default: ({ row }) => {
        return <BankView bank={row} />;
      },
    },
  },
  {
    title: $t('pages.common.status'),
    field: 'payoutStatus',
    slots: {
      default: ({ row }) => {
        return renderDict(row.payoutStatus, DictEnum.payout_order_status);
      },
    },
  },
  {
    title: $t('balance.failureMessage'),
    field: 'failMessage',
  },
  {
    title: $t('pages.common.action'),
    field: 'actions',
    width: 'auto',
    fixed: 'right',
    slots: {
      default: 'actions',
    },
  },
];

const currencyOptions = [
  { label: 'USD - US  Dollar', value: 'USD' },
  { label: 'HKD - Hong Kong Dollar', value: 'HKD' },
];

export const modalSchema: FormSchemaGetter = () => [
  {
    fieldName: 'currency',
    label: 'Currency',
    component: 'Select',
    rules: 'selectRequired',
    componentProps: {
      options: currencyOptions,
      allowClear: true,
    },
  },
  {
    fieldName: 'holder',
    component: 'Input',
    label: $t('balance.accountHolderName'),
    rules: 'required',
  },
  {
    fieldName: 'Select your bank',
    label: $t('balance.selectYourBank'),
    component: 'Select',
    componentProps: {
      options: [],
      getPopupContainer,
    },
    rules: 'selectRequired',
    // 港币 选择
    dependencies: {
      if: (model) => model?.currency === 'HKD',
      triggerFields: ['currency'],
    },
  },
  {
    fieldName: 'branch',
    label: $t('balance.selectYourBranch'),
    component: 'Select',
    componentProps: {
      options: [],
      getPopupContainer,
    },
    rules: 'selectRequired',
    // 港币 选择
    dependencies: {
      if: (model) => model?.currency === 'HKD',
      triggerFields: ['currency'],
    },
  },
  {
    fieldName: 'routingNumber',
    label: 'Router Number',
    component: 'Input',
    rules: z.string().regex(/^\d+$/, '只能为数字').length(9, '长度为9位'),
    // 美元 输入
    dependencies: {
      if: (model) => model?.currency === 'USD',
      triggerFields: ['currency'],
    },
  },
  {
    fieldName: 'bankName',
    label: $t('balance.bankName'),
    component: 'Input',
    rules: 'required',
    // 美元 输入
    dependencies: {
      if: (model) => model?.currency === 'USD',
      triggerFields: ['currency'],
    },
  },
  {
    fieldName: 'account',
    label: $t('balance.account'),
    component: 'Input',
    rules: 'required',
    dependencies: {
      rules() {
        return 'required';
      },
      triggerFields: ['account', 'confirmAccount'],
    },
  },
  {
    fieldName: 'confirmAccount',
    label: 'Confirm Account Number',
    component: 'Input',
    rules: 'required',
    dependencies: {
      rules(values) {
        return z
          .string()
          .refine(
            (value) => value === values.account,
            $t('balance.inputIsInconsistent'),
          );
      },
      triggerFields: ['account', 'confirmAccount'],
    },
  },
];

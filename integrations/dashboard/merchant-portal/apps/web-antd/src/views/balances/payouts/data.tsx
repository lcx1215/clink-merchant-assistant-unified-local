import type { ExtendedFormApi } from '@vben/common-ui';

import type { VbenFormSchema } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { z } from '#/adapter/form';
import { LocalTimeTooltip } from '#/components/common/index.js';
import { countryOptionsWithFlag } from '#/utils/country';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { renderDict } from '#/utils/render';
import { renderDakuanColumn } from '#/views/system/payout/components/dakuan';

import BankView from '../components/bank-view.vue';

export const columns: VxeColumnGetter = () => [
  {
    type: 'expand',
    width: 60,
    slots: { content: 'expand_content' },
  },
  {
    title: $t('balance.created'),
    field: 'createTime',
    slots: {
      default: ({ row }) => {
        return (
          <LocalTimeTooltip
            // popoverProps={{ placement: 'right' }}
            value={row.createTime}
          />
        );
      },
    },
  },
  {
    title: 'Payout ID',
    field: 'payoutId',
    slots: {
      default: ({ row }) => {
        return <span class="font-mono">{row.payoutId}</span>;
      },
    },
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
        return renderDakuanColumn(row, false);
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

// 暂时不要US
const waitForSelect = new Set(['HK', 'US']);
// 路由号码规则调整
const createRules = () =>
  z
    .string()
    .regex(/^\d+$/, $t('balance.addPayoutAccount.routingNumberPlaceholder'))
    .max(9, $t('balance.addPayoutAccount.routingNumberPlaceholder'));

export const modalSchema: (
  formApiGetter: () => ExtendedFormApi,
) => VbenFormSchema[] = (formApiGetter) => [
  {
    fieldName: 'merchantSettlementId',
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
  },
  {
    label: $t('balance.accountType'),
    fieldName: 'accountType',
    component: 'RadioGroup',
    componentProps: (model) => ({
      options: getDictOptions(DictEnum.payout_account_type),
      buttonStyle: 'solid',
      optionType: 'button',
      onChange() {
        model.accountNo = undefined;
        model.confirmAccount = undefined;
      },
    }),
    defaultValue: 'BANK',
    dependencies: {
      disabled: (model) => !!model?.merchantSettlementId,
      triggerFields: ['merchantSettlementId'],
    },
  },
  {
    fieldName: 'countryCode',
    label: $t('balance.countryOrRegion'),
    component: 'Select',
    rules: 'selectRequired',
    componentProps: {
      options: countryOptionsWithFlag().filter((item) =>
        waitForSelect.has(item.value),
      ),
      fieldNames: { label: 'labelWithFlag' },
      allowClear: true,
    },
    dependencies: {
      if: (model) => model?.accountType === 'BANK',
      triggerFields: ['accountType'],
    },
  },
  {
    fieldName: 'accountHolder',
    component: 'Input',
    label: $t('balance.addPayoutAccount.accountHolderLabel'),
    componentProps: {
      placeholder: $t('balance.addPayoutAccount.accountHolderPlaceholder'),
    },
    rules: 'required',
    dependencies: {
      if: (model) => model?.accountType === 'BANK',
      triggerFields: ['accountType'],
    },
  },
  {
    fieldName: 'bankCode',
    label: $t('balance.addPayoutAccount.bankNameLabel'),
    component: 'Select',
    componentProps: {
      options: [],
      getPopupContainer,
      placeholder: $t('balance.addPayoutAccount.bankPlaceholder'),
      showSearch: true,
      optionFilterProp: 'label',
    },
    formFieldProps: {
      label: $t('balance.addPayoutAccount.bankValidationLabel'),
    },
    rules: 'selectRequired',
    // 港币 选择
    dependencies: {
      if: (model) =>
        model?.countryCode === 'HK' && model?.accountType === 'BANK',
      triggerFields: ['countryCode', 'accountType'],
    },
  },
  {
    fieldName: 'branchCode',
    label: $t('balance.addPayoutAccount.branchCodeLabel'),
    component: 'Input',
    componentProps: {
      placeholder: $t('balance.addPayoutAccount.branchCodePlaceholder'),
    },
    rules: 'required',
    // 港币 选择
    dependencies: {
      if: (model) =>
        model?.countryCode === 'HK' && model?.accountType === 'BANK',
      triggerFields: ['countryCode', 'accountType'],
    },
  },
  // {
  //   fieldName: 'bankName',
  //   label: $t('balance.bankName'),
  //   component: 'Input',
  //   rules: 'required',
  //   // 美元 输入
  //   dependencies: {
  //     if: (model) => model?.countryCode === 'US',
  //     triggerFields: ['countryCode'],
  //   },
  // },
  {
    fieldName: 'routingNumber',
    label: $t('balance.addPayoutAccount.routingNumberLabel'),
    component: 'Input',
    componentProps: {
      placeholder: $t('balance.addPayoutAccount.routingNumberPlaceholder'),
    },
    rules: createRules(),
    // 调整规则原写法
    // z
    //   .string()
    //   .regex(/^\d+$/, $t('balance.numberValidation'))
    //   .length(9, $t('balance.maxLengthRequired', { length: 9 })),
    //   .length(9, $t('balance.maxLengthRequired', 9, { named: { length: 9} })),
    // 美元 输入
    dependencies: {
      if: (model) =>
        model?.countryCode === 'US' && model?.accountType === 'BANK',
      triggerFields: ['countryCode', 'accountType'],
    },
  },

  {
    label: $t('balance.addressNickname'),
    fieldName: 'accountName',
    component: 'Input',
    dependencies: {
      if: (model) => model?.accountType === 'CRYPTO',
      triggerFields: ['accountType'],
    },
    rules: 'required',
  },
  {
    label: $t('balance.networkType'),
    fieldName: 'networkType',
    component: 'Select',
    componentProps: {
      options: getDictOptions(DictEnum.payout_crypto_network_type),
      getPopupContainer,
      showSearch: true,
      optionFilterProp: 'label',
      allowClear: true,
    },
    dependencies: {
      if: (model) => model?.accountType === 'CRYPTO',
      triggerFields: ['accountType'],
    },
    rules: 'selectRequired',
  },
  {
    fieldName: 'accountNo',
    label: () => {
      return formApiGetter?.()?.form.values.accountType === 'CRYPTO'
        ? $t('balance.cryptoAddress')
        : $t('balance.addPayoutAccount.accountNumberLabel');
    },
    component: 'Input',
    componentProps: (model) =>
      model.accountType === 'BANK'
        ? {
            placeholder: $t(
              'balance.addPayoutAccount.accountNumberPlaceholder',
            ),
          }
        : {},
    dependencies: {
      rules: (values) => {
        if (values.accountType === 'CRYPTO') {
          return z.string({ message: $t('ui.formRules.required') });
        }

        return z
          .string({
            message: $t('balance.addPayoutAccount.accountNumberPlaceholder'),
          })
          .min(1, $t('balance.addPayoutAccount.accountNumberPlaceholder'))
          .regex(/^\d+$/, $t('balance.numberValidation'));
      },
      triggerFields: ['confirmAccount', 'accountType'],
    },
  },
  {
    fieldName: 'confirmAccount',
    label: () => {
      return formApiGetter?.()?.form.values.accountType === 'CRYPTO'
        ? $t('balance.confirmAccountNumberTip')
        : $t('balance.addPayoutAccount.confirmAccountNumberLabel');
    },
    component: 'Input',
    componentProps: (model) =>
      model.accountType === 'BANK'
        ? {
            placeholder: $t(
              'balance.addPayoutAccount.confirmAccountNumberPlaceholder',
            ),
          }
        : {},
    rules: 'required',
    dependencies: {
      rules(values) {
        if (values.accountType === 'CRYPTO') {
          return z
            .string({ message: $t('ui.formRules.required') })
            .refine(
              (value) => value === values.accountNo,
              $t('balance.inputIsInconsistent'),
            );
        }
        return z
          .string({
            message: $t(
              'balance.addPayoutAccount.confirmAccountNumberPlaceholder',
            ),
          })
          .min(
            1,
            $t('balance.addPayoutAccount.confirmAccountNumberPlaceholder'),
          )
          .regex(/^\d+$/, $t('balance.numberValidation'))
          .refine(
            (value) => value === values.accountNo,
            $t('balance.addPayoutAccount.accountNumberMismatch'),
          );
      },
      triggerFields: ['accountNo', 'confirmAccount', 'accountType'],
    },
  },
];

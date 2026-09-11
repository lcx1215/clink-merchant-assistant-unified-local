import type { Dayjs } from 'dayjs';

import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter, VxeGridProps } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import { DatePicker, Input } from 'ant-design-vue';
import dayjs from 'dayjs';

import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';
import { renderDict } from '#/utils/render';
import { currencyOptions } from '#/views/product/currency';

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      options: getDictOptions(DictEnum.hosted_flag),
    },
    fieldName: 'hostedFlag',
    label: $t('merchant.fee.hostedFlag'),
  },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      options: getDictOptions(DictEnum.fee_type),
    },
    fieldName: 'feeType',
    label: $t('merchant.fee.feeType'),
  },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      options: getDictOptions(DictEnum.fee_trans_type),
    },
    fieldName: 'transType',
    label: $t('merchant.fee.transType'),
  },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      options: getDictOptions(DictEnum.fee_payment_method),
    },
    fieldName: 'paymentMethod',
    label: $t('merchant.fee.paymentMethod'),
  },
];

export const editRules: () => VxeGridProps['editRules'] = () => ({
  feeRate: [
    {
      required: true,
      message: $t('merchant.fee.feeRateRequired'),
      pattern: /^0(\.\d{1,4}|\.0{0,3})?$/,
    },
  ],
  fixedFee: [
    {
      required: true,
      validator({ row }) {
        const value = row.fixedFee;
        const currency = row.currency;
        const v = String(value);

        // 获取货币允许的小数点
        const currencyInfo = currencyOptions.find(
          (item) => item.value === currency,
        );

        if (!currencyInfo || !v) {
          return Promise.reject(new Error($t('ui.formRules.required')));
        }

        // 先校验数字
        // 判断是否为`数字/带小数数字`
        if (!/^\d+(?:\.\d+)?$/.test(v)) {
          return Promise.reject(
            new Error($t('product.productCurrencyValidation')),
          );
        }

        // 判断是否符合小数点要求
        const minUnit = currencyInfo.minUnit;
        // 需要判断value不能带小数点的情况 即minUnit为0
        // 小数点为0 校验是否为纯数字
        if (minUnit === 0 && !/^\d+$/.test(v)) {
          return Promise.reject(
            new Error($t('product.productCurrencyValidation')),
          );
        }
        // 不需要校验小数点
        if (minUnit !== 0) {
          // 判断是否符合小数点要求
          const valid = new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(v);
          if (!valid) {
            return Promise.reject(
              new Error($t('product.productCurrencyValidation')),
            );
          }
        }

        return Promise.resolve();
      },
    },
  ],
  effectiveTime: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired'),
    },
    {
      required: true,
      message: $t('merchant.fee.effectiveTimeRequired'),
      validator: ({ cellValue }) => {
        const current = cellValue;
        // 是否在今天日期之前
        const isBeforeDate = dayjs(current).isBefore(
          dayjs().subtract(1, 'days'),
        );
        if (isBeforeDate) {
          return Promise.reject(
            new Error($t('merchant.fee.effectiveTimeRequired')),
          );
        }
        return Promise.resolve();
      },
    },
  ],
});

function renderDefault(value: null | string) {
  if (!value) {
    return <span class={'font-medium text-red-500'}>请填写字段</span>;
  }
  return value;
}

const disabledDate = (current: Dayjs) => {
  return current && current.isBefore(dayjs().subtract(1, 'days'));
};

export const columns: VxeColumnGetter = () => [
  {
    title: $t('merchant.fee.hostedFlag'),
    field: 'hostedFlag',
    slots: {
      default: ({ row }) => {
        return renderDict(row.hostedFlag, DictEnum.hosted_flag);
      },
    },
  },
  {
    title: $t('merchant.fee.feeType'),
    field: 'feeType',
    slots: {
      default: ({ row }) => {
        return renderDict(row.feeType, DictEnum.fee_type);
      },
    },
  },
  {
    title: $t('merchant.fee.transType'),
    field: 'transType',
    slots: {
      default: ({ row }) => {
        return renderDict(row.transType, DictEnum.fee_trans_type);
      },
    },
  },
  {
    title: $t('merchant.fee.paymentMethod'),
    field: 'paymentMethod',
    slots: {
      default: ({ row }) => {
        return renderDict(row.paymentMethod, DictEnum.fee_payment_method);
      },
    },
  },
  {
    title: $t('merchant.fee.feeRate'),
    field: 'feeRate',
    slots: {
      default: ({ row }) => {
        return renderDefault(row.feeRate);
      },
      edit: ({ row, $grid }) => {
        return (
          <Input
            // 需要手动调用校验
            onChange={() => {
              $grid?.validateField(row, 'feeRate');
            }}
            placeholder={$t('ui.formRules.required')}
            v-model:value={row.feeRate}
          ></Input>
        );
      },
    },
    editRender: {},
  },
  {
    title: $t('merchant.fee.fixedFee'),
    field: 'fixedFee',
    slots: {
      default: ({ row }) => {
        const value = row.fixedFee;
        const currency = row.currency;
        if (!value) {
          return <span class={'font-medium text-red-500'}>请填写字段</span>;
        }
        return (
          <div>
            {currency} <span class={'font-medium'}>{value}</span>
          </div>
        );
      },
      edit: ({ row, $grid }) => {
        return (
          <Input
            // 需要手动调用校验
            onChange={() => {
              $grid?.validateField(row, 'fixedFee');
            }}
            placeholder={$t('ui.formRules.required')}
            v-model:value={row.fixedFee}
          >
            {{
              addonBefore: () => <span>{row.currency}</span>,
            }}
          </Input>
        );
      },
    },
    editRender: {},
  },
  {
    title: $t('merchant.fee.effectiveTime'),
    field: 'effectiveTime',
    slots: {
      default: ({ row }) => {
        if (!row.effectiveTime) {
          return <span class={'font-medium text-red-500'}>请填写字段</span>;
        }
        return dayjs(row.effectiveTime).format('YYYY-MM-DD');
      },
      edit: ({ row, $grid }) => {
        return (
          <DatePicker
            allow-clear
            class="w-full"
            disabled-date={disabledDate}
            format="YYYY-MM-DD"
            // 需要手动调用校验
            onChange={() => {
              $grid?.validateField(row, 'effectiveTime');
            }}
            open={true}
            /**
             * https://github.com/x-extends/vxe-table/issues/1752#issuecomment-1623165630
             * 失焦和选中冲突
             */
            popupClassName="vxe-table--ignore-clear"
            v-model:value={row.effectiveTime}
            value-format="YYYY-MM-DD"
          />
        );
      },
    },
    editRender: {},
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    resizable: false,
    width: 'auto',
  },
];

import type { ChangeEvent } from 'ant-design-vue/es/_util/EventInterface';

import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Image } from 'ant-design-vue';

import { z } from '#/adapter/form';
import { LocalTimeTooltip } from '#/components/common';
import { StripeTip } from '#/components/migration';
import { withThousandsSeparator } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';

import { RECURRING_PRICING_MODELS } from './common';
import { currencyOptions } from './currency';

export const activeOptions = () => [
  { label: $t('product.active'), value: '1', color: 'blue' },
  { label: $t('product.inactive'), value: '0', color: 'default' },
];
/**
 * 支付方式
 */
const paymentTypeOptions = () => [
  { label: $t('product.priceForm.typeOptions.recurring'), value: 'SUBSCRIBE' },
  { label: $t('product.priceForm.typeOptions.oneOff'), value: 'ONETIME' },
];

/**
 * 免费试用 单位 目前只有天
 */
export const freeUnitOptions = () => [
  { label: $t('product.priceForm.trialUnit'), value: 'Days' },
];

export const columns: VxeColumnGetter = () => [
  {
    type: 'expand',
    width: 60,
    slots: { content: 'expand_content' },
  },
  {
    title: 'Logo',
    field: 'image',
    width: 60,
    slots: {
      default: ({ row }) => {
        return (
          <Image
            onClick={(e) => e.stopPropagation()}
            src={row.imageUrl ?? ''}
            width={40}
          ></Image>
        );
      },
    },
  },
  {
    title: $t('product.detail.productId'),
    field: 'productId',
    minWidth: 180,
    slots: {
      default: ({ row }) => {
        return (
          <div style={{ fontFamily: 'monospace' }}>
            {row.productId}
            {row.mirroring && <StripeTip />}
          </div>
        );
      },
    },
  },
  {
    title: $t('product.merchantName'),
    field: 'merchantName',
    minWidth: 160,
  },
  {
    title: $t('product.name'),
    field: 'name',
    minWidth: 160,
  },
  {
    title: $t('product.status'),
    field: 'isActive',
    slots: { default: 'isActive' },
    minWidth: 100,
  },
  {
    title: $t('product.createdAt'),
    field: 'createTime',
    minWidth: 160,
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
    title: $t('product.updatedAt'),
    field: 'updateTime',
    formatter: ({ cellValue }) => cellValue ?? '-',
    minWidth: 160,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: $t('pages.common.action'),
    width: 'auto',
  },
];

export const drawerSchema: FormSchemaGetter = () => [
  // 商品ID
  {
    component: 'Input',
    fieldName: 'productId',
    dependencies: {
      triggerFields: [''],
      show: false,
    },
  },
  // 默认价格ID
  {
    component: 'Input',
    fieldName: 'defaultPrice',
    dependencies: {
      triggerFields: [''],
      show: false,
    },
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: $t('product.name'),
    componentProps(model) {
      return {
        onChange: (e: ChangeEvent) => {
          const input = e.target;
          const originalValue = input.value;

          // 处理首尾空格
          let newValue = originalValue || '';
          // 处理开头的空格（如果有）
          if (newValue.startsWith(' ')) {
            newValue = newValue.replace(/^\s+/, '');
          }

          // 处理结尾的空格（如果有）
          if (newValue.endsWith(' ')) {
            newValue = newValue.replace(/\s+$/, '');
          }

          model.name = newValue;
        },
      };
    },
    rules: z
      .string()
      .min(1, $t('product.productMinLengthRequired'))
      .max(50, $t('product.productMaxLengthRequired', [50])),
  },
  {
    component: 'I18nNameInput',
    fieldName: 'localizedNames',
    label: $t('product.localizedNames'),
    defaultValue: {},
  },
  {
    component: 'Textarea',
    fieldName: 'description',
    label: $t('product.description'),
  },
  {
    component: 'ImageUploadCropper',
    fieldName: 'image',
    label: $t('product.image'),
    componentProps: {
      cropperMode: 'contain',
      data: { UploadType: 'product_image' },
    },
    rules: z.string().min(1, $t('pages.common.uploadRequired')),
  },
  {
    component: 'PriceInput',
    fieldName: 'priceBoList',
    label: $t('product.prices'),
    defaultValue: [],
    rules: z.array(z.object({})).min(1, $t('product.productPriceMinRequired')),
  },
  {
    component: 'Select',
    fieldName: 'taxCategory',
    label: $t('product.taxCategory.label'),
    rules: 'required',
    componentProps: {
      style: {
        width: '100%',
      },
      options: [
        {
          label: $t('product.taxCategory.digital'),
          value: 'DigitalGoodsOrService',
        },
        {
          label: $t('product.taxCategory.ebook'),
          value: 'Ebook',
        },
        {
          label: $t('product.taxCategory.saas'),
          value: 'SoftwareService',
        },
      ],
    },
  },
];

export const DEFAULT_CURRENCY = 'USD';

const MAX_UNIT_COUNT_LIMIT = 2_000_000_000;

export const priceDrawerSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'priceId',
    dependencies: {
      triggerFields: [''],
      show: false,
    },
  },
  {
    component: 'Input',
    fieldName: 'productId',
    dependencies: {
      triggerFields: [''],
      show: false,
    },
  },
  {
    component: 'RadioGroup',
    fieldName: 'priceType',
    label: $t('product.priceForm.typeLabel'),
    defaultValue: 'SUBSCRIBE',
    componentProps: {
      options: paymentTypeOptions(),
      optionType: 'button',
      buttonStyle: 'solid',
    },
    rules: 'required',
  },
  {
    component: 'RadioGroup',
    fieldName: 'tiersMode',
    label: $t('product.pricingModel'),
    componentProps: {
      options: getDictOptions(DictEnum.recurring_pricing_models),
      optionType: 'button',
      buttonStyle: 'solid',
    },
    defaultValue: RECURRING_PRICING_MODELS.FLAT_RATE,
    rules: 'required',
    dependencies: {
      // 订阅才显示
      if: (model) => model.priceType === 'SUBSCRIBE',
      triggerFields: ['priceType'],
    },
  },
  {
    component: 'Input',
    fieldName: 'unitAmount',
    label: $t('product.priceForm.amount'),
    rules: 'required',
    dependencies: {
      triggerFields: ['unitAmount', 'currency'],
      rules: (model) => {
        // 获取货币允许的小数点
        const currencyInfo = currencyOptions.find(
          (item) => item.value === model.currency,
        );

        return z
          .string({ message: $t('ui.formRules.required') })
          .refine((value) => {
            if (!currencyInfo) {
              return true;
            }
            // 先校验数字
            // 判断是否为`数字/带小数数字`
            if (!/^\d+(?:\.\d+)?$/.test(value)) {
              return false;
            }

            // 判断是否符合小数点要求
            const minUnit = currencyInfo.minUnit;
            // 需要判断value不能带小数点的情况 即minUnit为0
            // 小数点为0 校验是否为纯数字
            if (minUnit === 0) {
              return /^\d+$/.test(value);
            }
            // 判断是否符合小数点要求
            return new RegExp(`^\\d+(\\.\\d{1,${minUnit}})?$`).test(value);
          }, $t('product.productCurrencyValidation'));
      },
    },
  },
  // 定价模式为套餐定价需要填写
  {
    component: 'Input',
    fieldName: 'divideBy',
    componentProps: {
      addonBefore: $t('product.per'),
      addonAfter: $t('product.unit'),
    },
    dependencies: {
      if: (model) =>
        model.tiersMode === RECURRING_PRICING_MODELS.PER_SEAT &&
        model.priceType === 'SUBSCRIBE',
      triggerFields: ['tiersMode', 'priceType'],
    },
    hideLabel: true,
    // 必须大于0 整数
    rules: z.string({ message: $t('ui.formRules.required') }).regex(
      /^([1-9]\d{0,8}|1\d{9}|20{9})$/,
      $t('product.greaterThan0', {
        max: withThousandsSeparator(MAX_UNIT_COUNT_LIMIT.toString()),
      }),
    ),
  },
  // 附属币种使用
  {
    component: 'Input',
    label: '',
    fieldName: 'extInfoBo',
  },
  {
    component: 'Input',
    fieldName: 'currency',
    label: 'currency',
    defaultValue: DEFAULT_CURRENCY,
    dependencies: {
      show: false,
      triggerFields: [''],
    },
  },
  {
    component: 'Select',
    fieldName: 'interval',
    label: $t('product.priceForm.billingPeriod'),
    componentProps: {
      options: getDictOptions(DictEnum.recurring_billing_period),
      style: {
        width: '100%',
      },
    },
    dependencies: {
      if: (values) => values.priceType === 'SUBSCRIBE',
      triggerFields: ['priceType'],
    },
    defaultValue: 'month',
    rules: 'required',
  },
  {
    component: 'InputNumber',
    fieldName: 'intervalCount',
    label: $t('product.priceForm.customDays'),
    defaultValue: 1,
    componentProps: {
      addonAfter: $t('product.priceForm.trialUnit'),
      min: 1,
      precision: 0,
    },
    dependencies: {
      if: (values) =>
        values.priceType === 'SUBSCRIBE' && values.interval === 'custom',
      triggerFields: ['priceType', 'interval'],
    },
    rules: z
      .number({ message: $t('ui.formRules.required') })
      .int($t('ui.formRules.required'))
      .positive($t('ui.formRules.required')),
  },
  {
    component: 'Switch',
    fieldName: 'hasTrial',
    label: $t('product.priceForm.hasTrial'),
    defaultValue: false,
    dependencies: {
      if: (values) => values.priceType === 'SUBSCRIBE',
      triggerFields: ['priceType'],
    },
  },
  {
    component: 'InputNumber',
    fieldName: 'trialDays',
    label: $t('product.priceForm.trialDays'),
    defaultValue: '7',
    dependencies: {
      if: (values) => values.hasTrial && values.priceType === 'SUBSCRIBE',
      triggerFields: ['hasTrial', 'priceType'],
    },
    // rules: z
    //   .string()
    //   .regex(
    //     /^(?:[3-9]|[1-9]\d|[1-6]\d{2}|7[0-2]\d)$/,
    //     $t('product.freeSubscriptionDaysValidation'),
    //   ),
  },
  {
    component: 'Switch',
    fieldName: 'isDefaultPrice',
    label: $t('product.priceForm.isDefault'),
    defaultValue: false,
  },
];

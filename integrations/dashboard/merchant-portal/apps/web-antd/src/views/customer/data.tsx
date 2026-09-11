import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { z } from '#/adapter/form';
import { LocalTimeTooltip } from '#/components/common';
import { StripeTip } from '#/components/migration';
import { countryOptionsWithFlag } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

export const columns: VxeColumnGetter = () => [
  {
    title: $t('customer.name'),
    field: 'customerName',
    align: 'left',
  },
  {
    title: $t('customer.customerId'),
    field: 'customerId',
    align: 'left',
    slots: {
      default: ({ row }) => {
        return (
          <div
            class="flex items-center gap-1"
            style={{ fontFamily: 'monospace' }}
          >
            {row.customerId}
            {row.mirroring && <StripeTip />}
          </div>
        );
      },
    },
  },
  {
    title: $t('customer.email'),
    field: 'email',
    align: 'left',
  },
  {
    title: $t('customer.defaultPaymentMethod'),
    field: 'defaultPayment',
    align: 'left',
    slots: {
      default: 'defaultPayment',
    },
  },
  {
    title: $t('customer.createTime'),
    field: 'createTime',
    align: 'left',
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

/**
 * 必须填写地址的国家
 * 英国GBR  美国USA  加拿大CAN 澳大利亚AUS
 */
const countryOfRequiredAddress = new Set(['AU', 'CA', 'GB', 'NZ', 'US']);

export const modalSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
    fieldName: 'customerId',
    label: 'id',
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: $t('customer.name'),
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'email',
    label: $t('customer.email'),
    rules: z.string().email($t('profile.emailRequired')),
  },
  {
    component: 'Select',
    fieldName: 'locale',
    label: $t('customer.locale'),
    componentProps: {
      options: getDictOptions(DictEnum.customer_locale),
      getPopupContainer,
    },
    // rules: 'required',
  },
  {
    component: 'Select',
    fieldName: 'billingAddressJson.country',
    label: $t('customer.country'),
    // rules: 'required',
    componentProps: {
      options: countryOptionsWithFlag(),
      fieldNames: { label: 'labelWithFlag' },
      getPopupContainer,
      showSearch: true,
      optionFilterProp: 'label',
    },
  },
  {
    component: 'Input',
    fieldName: 'billingAddressJson.line1',
    label: $t('customer.address1'),
    defaultValue: '',
    dependencies: {
      rules: (form) => {
        if (countryOfRequiredAddress.has(form?.billingAddressJson?.country)) {
          return 'required';
        }
        return z.string().optional();
      },
      if: (form) =>
        countryOfRequiredAddress.has(form?.billingAddressJson?.country),
      triggerFields: ['billingAddressJson'],
    },
  },
  {
    component: 'Input',
    fieldName: 'billingAddressJson.line2',
    label: $t('customer.address2'),
    defaultValue: '',
    dependencies: {
      if: (form) =>
        countryOfRequiredAddress.has(form?.billingAddressJson?.country),
      triggerFields: ['billingAddressJson'],
    },
  },
  {
    component: 'Input',
    fieldName: 'billingAddressJson.city',
    label: $t('customer.city'),
    dependencies: {
      rules: (form) => {
        if (countryOfRequiredAddress.has(form?.billingAddressJson?.country)) {
          return 'required';
        }
        return z.nullable(z.string()).or(z.string().optional());
      },
      if: (form) =>
        countryOfRequiredAddress.has(form?.billingAddressJson?.country),
      triggerFields: ['billingAddressJson'],
    },
  },
  {
    component: 'Input',
    fieldName: 'billingAddressJson.region',
    label: $t('customer.region'),
    dependencies: {
      rules: (form) => {
        if (countryOfRequiredAddress.has(form?.billingAddressJson?.country)) {
          return 'required';
        }
        return z.nullable(z.string()).or(z.string().optional());
      },
      if: (form) =>
        countryOfRequiredAddress.has(form?.billingAddressJson?.country),
      triggerFields: ['billingAddressJson'],
    },
  },
  {
    component: 'Input',
    fieldName: 'billingAddressJson.postalCode',
    label: $t('customer.postalCode'),
    dependencies: {
      rules: (form) => {
        const msg = $t('customer.postalCodeLengthRequired', {
          min: 1,
          max: 10,
        });
        if (countryOfRequiredAddress.has(form?.billingAddressJson?.country)) {
          return z.string({ message: msg }).min(1, msg).max(10, msg);
        }
        return z.string().optional();
      },
      if: (form) =>
        countryOfRequiredAddress.has(form?.billingAddressJson?.country),
      triggerFields: ['billingAddressJson'],
    },
  },
];

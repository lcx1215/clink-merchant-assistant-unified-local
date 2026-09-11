import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { getPopupContainer } from '@vben/utils';

import { PlusCircleOutlined } from '@ant-design/icons-vue';

import { z } from '#/adapter/form';
import { $t } from '#/locales';
import { getDictOptions } from '#/utils/dict';
import { renderDict } from '#/utils/render';

// const timezoneList = [
//   'GMT-12:00',
//   'GMT-11:00',
//   'GMT-10:00',
//   'GMT-09:00',
//   'GMT-08:00',
//   'GMT-07:00',
//   'GMT-06:00',
//   'GMT-05:00',
//   'GMT-04:00',
//   'GMT-03:00',
//   'GMT-02:00',
//   'GMT-01:00',
//   'GMT+00:00',
//   'GMT+01:00',
//   'GMT+02:00',
//   'GMT+03:00',
//   'GMT+04:00',
//   'GMT+05:00',
//   'GMT+06:00',
//   'GMT+07:00',
//   'GMT+08:00',
//   'GMT+09:00',
//   'GMT+10:00',
//   'GMT+11:00',
//   'GMT+12:00',
// ];

/**
 * 商户名称正则表达式
 * 只能包含字母、数字和空格
 */
export const merchantNamePattern = /^[\p{L}\p{N} _-]+$/u;

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'merchantId',
    label: $t('settings.merchant.id'),
  },
  {
    component: 'Input',
    fieldName: 'merchantName',
    label: $t('settings.merchant.name'),
  },
  {
    component: 'Select',
    componentProps: {
      options: getDictOptions(DictEnum.sys_merchant_status),
    },
    fieldName: 'status',
    label: $t('pages.common.status'),
  },
];

export const columns: VxeColumnGetter = () => [
  {
    title: 'Logo',
    field: 'logo',
    slots: { default: 'logo' },
    width: 80,
  },
  {
    title: $t('settings.merchant.id'),
    field: 'merchantId',
    minWidth: 160,
    slots: {
      default: ({ row }) => {
        return (
          <span style={{ fontFamily: 'monospace' }}>{row.merchantId}</span>
        );
      },
    },
  },
  {
    title: $t('settings.merchant.name'),
    field: 'merchantName',
    minWidth: 160,
  },
  {
    title: $t('settings.merchant.contact'),
    field: 'contactInfo.nickName',
    formatter: ({ cellValue }) => cellValue || '-',
    minWidth: 160,
  },
  {
    title: $t('settings.merchant.email'),
    field: 'contactInfo.email',
    formatter: ({ cellValue }) => cellValue || '-',
    minWidth: 160,
  },
  {
    title: $t('settings.merchant.phone'),
    field: 'contactInfo.phonenumber',
    formatter: ({ cellValue }) => cellValue || '-',
    minWidth: 160,
  },
  {
    title: $t('settings.merchant.createTime'),
    field: 'createTime',
    minWidth: 160,
  },
  {
    title: $t('pages.common.status'),
    field: 'status',
    width: 120,
    slots: {
      default: ({ row }) => {
        return renderDict(row.status, DictEnum.sys_merchant_status);
      },
    },
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: $t('pages.common.action'),
    width: 'auto',
  },
];

export const COMPANY_ADD = 'COMPANY_ADD';
export const companyAddOption = () => ({
  label: (
    <div class="flex items-center gap-2">
      <PlusCircleOutlined />
      <span class="font-semibold">
        {$t('settings.merchant.companyInfoAdd')}
      </span>
    </div>
  ),
  value: COMPANY_ADD,
});

export const drawerSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
    fieldName: 'merchantId',
    label: 'merchantId',
  },
  {
    component: 'Input',
    fieldName: 'merchantName',
    label: $t('settings.merchant.name'),
    // 只能为字符+空格
    rules: z
      .string()
      .min(1, $t('ui.formRules.required'))
      .regex(merchantNamePattern, $t('settings.merchant.nameRule')),
  },
  {
    component: 'Select',
    fieldName: 'contactId',
    componentProps: {
      getPopupContainer,
    },
    label: $t('settings.merchant.contact'),
    rules: 'selectRequired',
  },
  {
    component: 'Select',
    fieldName: 'timezone',
    label: $t('settings.merchant.timezone'),
    componentProps: {
      getPopupContainer,
      showSearch: true,
      optionFilterProp: 'label',
    },
    rules: 'selectRequired',
  },
  // {
  //   component: 'Select',
  //   fieldName: 'countryCode',
  //   label: $t('customer.country'),
  //   componentProps: {
  //     getPopupContainer,
  //     options: countryOptionsWithFlag(),
  //     fieldNames: { label: 'labelWithFlag' },
  //     showSearch: true,
  //     optionFilterProp: 'label',
  //   },
  //   rules: 'selectRequired',
  // },
  {
    component: 'ImageUploadCropper',
    fieldName: 'logo',
    label: 'Logo',
    componentProps: {
      cropperMode: 'contain',
      data: { UploadType: 'merchant_logo' },
    },
    rules: z.string().min(1, $t('pages.common.uploadRequired')),
  },
  {
    component: 'Select',
    fieldName: 'entityId',
    label: $t('settings.merchant.companyInfo'),
    componentProps: {
      getPopupContainer,
    },
    rules: 'selectRequired',
  },
  {
    component: 'Input',
    fieldName: 'extra',
    dependencies: {
      triggerFields: ['entityId'],
      if: (model) => model?.entityId === COMPANY_ADD,
    },
  },
  {
    component: 'Textarea',
    fieldName: 'remark',
    label: $t('pages.common.remark'),
  },
];

export interface MerchantInfo {
  createBy: string;
  createTime: string;
  updateBy: string;
  updateTime: string;
  merchantId: string;
  merchantName: string;
  logo: null | string;
  timezone: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  countryCode: any;
  status: string;
  remark: null | string;
}

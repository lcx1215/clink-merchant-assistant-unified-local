import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { getPopupContainer } from '@vben/utils';

import dayjs from 'dayjs';

import { z } from '#/adapter/form';
import { OptionsTag } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

export const keyStatusOptions = [
  { label: 'active', value: 'active', color: 'success' },
  { label: 'expired', value: 'expired', color: 'error' },
];

export const autoGenerateOptions = [
  { label: '自动生成', value: 1 },
  { label: '手动添加', value: 2 },
];

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'name',
    label: 'Name',
  },
  {
    component: 'Select',
    fieldName: 'type',
    label: 'Type',
    componentProps: {
      getPopupContainer,
      options: getDictOptions('kms_keys_type'),
    },
  },
  {
    component: 'Select',
    fieldName: 'status',
    label: 'Status',
    componentProps: {
      getPopupContainer,
      options: keyStatusOptions,
    },
  },
];

export const columns: VxeGridProps['columns'] = [
  {
    title: 'ID',
    field: 'id',
  },
  {
    title: 'Name',
    field: 'name',
  },
  {
    title: 'Type',
    field: 'type',
  },
  {
    title: 'Version',
    field: 'version',
  },
  {
    title: 'Valid From',
    field: 'validFrom',
  },
  {
    title: 'Valid To',
    field: 'validTo',
  },
  {
    title: 'Status',
    field: 'status',
    width: 120,
    slots: {
      default: ({ row }) => {
        return (
          <OptionsTag
            options={keyStatusOptions}
            value={row.status}
          ></OptionsTag>
        );
      },
    },
  },
  {
    title: 'Create By',
    field: 'createBy',
  },
  {
    title: 'Update By',
    field: 'updateBy',
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 180,
  },
];

export const drawerSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
    fieldName: 'id',
    label: 'id',
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: 'Name',
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'version',
    label: 'Version',
    rules: 'required',
  },
  {
    component: 'Select',
    fieldName: 'type',
    componentProps: {
      getPopupContainer,
      options: getDictOptions('kms_keys_type'),
    },
    label: 'Type',
    defaultValue: 'RSA_4096',
    rules: 'required',
  },
  {
    component: 'RadioGroup',
    fieldName: 'keyPairGenerateFlag',
    label: 'Auto Generate',
    componentProps: {
      options: autoGenerateOptions,
      optionType: 'button',
      buttonStyle: 'solid',
    },
    defaultValue: 1,
  },
  {
    component: 'Textarea',
    fieldName: 'publicKey',
    label: 'Public Key',
    // rules: 'required',
    dependencies: {
      if: (form) =>
        form?.keyPairGenerateFlag === 2 &&
        form?.type === 'RSA_4096' &&
        !form?.id,
      triggerFields: ['keyPairGenerateFlag', 'type'],
    },
    componentProps: {
      rows: 4,
    },
  },
  {
    component: 'Textarea',
    fieldName: 'privateKey',
    label: 'Private Key',
    // rules: 'required',
    componentProps: {
      rows: 4,
    },
    dependencies: {
      if: (form) =>
        form?.keyPairGenerateFlag === 2 &&
        form?.type === 'RSA_4096' &&
        !form?.id,
      triggerFields: ['keyPairGenerateFlag', 'type'],
    },
  },
  {
    component: 'Textarea',
    fieldName: 'otherKey',
    label: 'Key',
    rules: 'required',
    dependencies: {
      if: (form) =>
        form?.keyPairGenerateFlag === 2 &&
        form?.type !== 'RSA_4096' &&
        !form?.id,
      triggerFields: ['keyPairGenerateFlag', 'type'],
    },
  },
  {
    component: 'Select',
    fieldName: 'adminPermissions',
    componentProps: {
      getPopupContainer,
      mode: 'multiple',
    },
    label: 'AdminPermissions',
    rules: 'selectRequired',
    defaultValue: [],
  },
  {
    component: 'Select',
    fieldName: 'userPermissions',
    componentProps: {
      getPopupContainer,
      mode: 'multiple',
    },
    label: 'UserPermissions',
    rules: 'selectRequired',
    defaultValue: [],
  },
  {
    component: 'Input',
    fieldName: 'servicePermissions',
    label: 'Service Permissions',
    rules: 'required',
  },
  {
    component: 'Textarea',
    fieldName: 'extension',
    label: 'Extra Config',
    rules: z
      .string()
      .refine((v) => {
        try {
          JSON.parse(v);
          return true;
        } catch {
          return false;
        }
      }, '请输入正确的JSON字符串')
      .optional()
      .or(z.literal('')),
    componentProps: {
      rows: 5,
    },
  },
  {
    component: 'DatePicker',
    fieldName: 'validFrom',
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
    fieldName: 'validTo',
    label: 'Valid To',
    componentProps: {
      format: 'YYYY-MM-DD HH:mm:ss',
      valueFormat: 'YYYY-MM-DD HH:mm:ss',
      showTime: true,
    },
  },
  {
    component: 'RadioGroup',
    componentProps: {
      options: keyStatusOptions,
      optionType: 'button',
      buttonStyle: 'solid',
    },
    defaultValue: 'active',
    fieldName: 'status',
    label: 'Status',
  },
  {
    component: 'Textarea',
    componentProps: {
      autoSize: true,
    },
    fieldName: 'description',
    label: 'Description',
  },
];

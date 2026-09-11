import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { z } from '#/adapter/form';
import { countryOptionsWithFlag, flagUrl } from '#/utils/country';

const countryShow = new Set(['HK', 'US']);

export const querySchema: FormSchemaGetter = () => [
  {
    label: 'Bank Name',
    fieldName: 'bankName',
    component: 'Input',
  },
  {
    label: 'Bank Code',
    fieldName: 'bankCode',
    component: 'Input',
  },
  {
    label: 'Country Code',
    fieldName: 'countryCode',
    component: 'Select',
    componentProps: {
      options: countryOptionsWithFlag().filter((item) =>
        countryShow.has(item.value),
      ),
      fieldNames: { label: 'labelWithFlag' },
    },
  },
];

export const columns: VxeColumnGetter = () => [
  {
    title: 'Bank Name',
    field: 'bankName',
    minWidth: 200,
  },
  {
    title: 'Bank Code',
    field: 'bankCode',
    minWidth: 80,
  },
  {
    title: 'Country',
    field: 'countryCode',
    minWidth: 100,
    slots: {
      default: ({ row }) => {
        const { countryCode } = row;
        return (
          <div class="flex items-center gap-1">
            <img class="size-4" src={`${flagUrl(countryCode)}`} />
            <span>{countryCode}</span>
          </div>
        );
      },
    },
  },
  {
    title: 'IBan',
    field: 'iban',
    minWidth: 80,
    formatter: ({ cellValue }) => cellValue || '-',
  },
  {
    title: 'Swift Bic',
    field: 'swiftBic',
    minWidth: 80,
    formatter: ({ cellValue }) => cellValue || '-',
  },
  {
    title: 'CreateBy',
    field: 'createBy',
    minWidth: 100,
  },
  {
    title: 'CreateTime',
    field: 'createTime',
    minWidth: 130,
  },
  {
    title: 'Actions',
    field: 'actions',
    width: 'auto',
    fixed: 'right',
    slots: {
      default: 'actions',
    },
  },
];

export const modalSchema: FormSchemaGetter = () => [
  {
    label: 'Bank Code',
    fieldName: 'bankCode',
    component: 'Input',
    rules: z.string().regex(/^\d+$/, 'Must be a number'),
  },
  {
    label: 'Bank Name',
    fieldName: 'bankName',
    component: 'Input',
    rules: 'required',
  },
  {
    label: 'Country',
    fieldName: 'countryCode',
    component: 'Select',
    componentProps: {
      options: countryOptionsWithFlag().filter((item) =>
        countryShow.has(item.value),
      ),
      fieldNames: { label: 'labelWithFlag' },
    },
    rules: 'selectRequired',
  },
  {
    label: 'IBan',
    fieldName: 'iban',
    component: 'Input',
  },
  {
    label: 'Swift Bic',
    fieldName: 'swiftBic',
    component: 'Input',
  },
];

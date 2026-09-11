import type { VNode } from 'vue';

import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { LocalTimeTooltip } from '#/components/common';
import { getDictOptions } from '#/utils/dict';
import { renderBrowserIcon, renderDict, renderOsIcon } from '#/utils/render';

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'ipaddr',
    label: 'IP地址',
  },
  {
    component: 'Input',
    fieldName: 'userName',
    label: '用户账号',
  },
  {
    component: 'Select',
    componentProps: {
      options: getDictOptions(DictEnum.SYS_COMMON_STATUS),
    },
    fieldName: 'status',
    label: '登录状态',
  },
  {
    component: 'RangePicker',
    fieldName: 'dateTime',
    label: '登录日期',
  },
];

export const columns: VxeColumnGetter = () => [
  { type: 'radio', width: 60 },
  {
    title: $t('settings.audit.userAccount'),
    field: 'userName',
  },
  {
    title: $t('settings.audit.loginPlatform'),
    field: 'clientKey',
  },
  {
    title: $t('settings.audit.ipAddress'),
    field: 'ipaddr',
  },
  {
    title: $t('settings.audit.ipLocation'),
    field: 'loginLocation',
  },
  {
    title: $t('settings.audit.browser'),
    field: 'browser',
    slots: {
      default: ({ row }) => {
        return renderBrowserIcon(row.browser) as VNode;
      },
    },
  },
  {
    title: $t('settings.audit.system'),
    field: 'os',
    slots: {
      default: ({ row }) => {
        /**
         *  Windows 10 or Windows Server 2016 太长了 分割一下 详情依旧能看到详细的
         */
        let value = row.os;
        if (value) {
          const split = value.split(' or ');
          if (split.length === 2) {
            value = split[0];
          }
        }
        return renderOsIcon(value) as VNode;
      },
    },
  },
  {
    title: $t('settings.audit.loginResult'),
    field: 'status',
    slots: {
      default: ({ row }) => {
        return renderDict(row.status, DictEnum.SYS_COMMON_STATUS);
      },
    },
  },
  {
    title: $t('settings.audit.information'),
    field: 'msg',
  },
  {
    title: $t('settings.audit.date'),
    field: 'loginTime',
    slots: {
      default: ({ row }) => {
        return <LocalTimeTooltip value={row.loginTime} />;
      },
    },
  },
  // {
  //   field: 'action',
  //   fixed: 'right',
  //   slots: { default: 'action' },
  //   title: '操作',
  //   width: 150,
  // },
];

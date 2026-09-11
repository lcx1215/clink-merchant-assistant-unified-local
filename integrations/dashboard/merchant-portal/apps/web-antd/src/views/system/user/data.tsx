import type { VNode } from 'vue';

import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeColumnGetter, VxeGridProps } from '#/adapter/vxe-table';
import type { DictData } from '#/api/system/dict/dict-data-model';

import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import dayjs from 'dayjs';

import { z } from '#/adapter/form';
import { LocalTimeTooltip } from '#/components/common';
import { renderBrowserIcon, renderOsIcon } from '#/utils/render';

export const columns = (roleOptions: DictData[]): VxeGridProps['columns'] => [
  {
    field: 'userId',
    title: $t('platform.user.userId'),
    minWidth: 100,
    slots: {
      default: ({ row }) => {
        return <span style={{ fontFamily: 'monospace' }}>{row.userId}</span>;
      },
    },
  },
  {
    field: 'nickName',
    title: $t('platform.user.nickName'),
    minWidth: 130,
  },
  {
    field: 'email',
    title: $t('platform.user.email'),
    minWidth: 130,
  },
  {
    field: 'roles',
    title: $t('platform.user.role'),
    minWidth: 130,
    slots: {
      default: ({ row }) => {
        const roles = row.roleIds as string[];
        const roleNames = roles
          .map((item) => {
            return (
              roleOptions.find((dict) => item === dict.dictValue)?.dictLabel ??
              '-'
            );
          })
          .join(', ');
        return roleNames || '-';
      },
    },
  },
  {
    field: 'avatar',
    title: $t('platform.user.avatar'),
    slots: { default: 'avatar' },
    minWidth: 80,
  },
  {
    field: 'createTime',
    title: $t('platform.user.createTime'),
    minWidth: 150,
    slots: {
      default: ({ row }) => {
        return <LocalTimeTooltip value={row.createTime} />;
      },
    },
  },
  {
    field: 'status',
    title: $t('pages.common.status'),
    slots: { default: 'status' },
    minWidth: 100,
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: $t('pages.common.action'),
    resizable: false,
    width: 'auto',
  },
];

export const drawerSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
    fieldName: 'userId',
  },
  {
    component: 'Input',
    fieldName: 'email',
    defaultValue: undefined,
    label: $t('platform.user.email'),
    /**
     * z.literal 是 Zod 中的一种类型，用于定义一个特定的字面量值。
     * 它可以用于确保输入的值与指定的字面量完全匹配。
     * 例如，你可以使用 z.literal 来确保某个字段的值只能是特定的字符串、数字、布尔值等。
     * 即空字符串也可通过校验
     */
    rules: z.string().email($t('platform.user.emailRequired')),
    dependencies: {
      triggerFields: ['userId'],
      componentProps(form) {
        return {
          disabled: !!form?.userId,
        };
      },
    },
  },
  {
    component: 'Input',
    fieldName: 'phonenumber',
    label: $t('platform.user.phoneNumber'),
    defaultValue: undefined,
    rules: z.string().optional().or(z.literal('')),
  },
  {
    component: 'Input',
    fieldName: 'nickName',
    label: $t('platform.user.nickName'),
    rules: 'required',
  },
  // {
  //   component: 'RadioGroup',
  //   componentProps: {
  //     buttonStyle: 'solid',
  //     options: getDictOptions(DictEnum.SYS_NORMAL_DISABLE),
  //     optionType: 'button',
  //   },
  //   defaultValue: '0',
  //   fieldName: 'status',
  //   formItemClass: 'col-span-2 lg:col-span-1',
  //   label: '状态',
  // },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      mode: 'multiple',
    },
    fieldName: 'roleIds',
    label: $t('platform.user.role'),
    rules: 'selectRequired',
  },
  {
    component: 'Select',
    componentProps: {
      getPopupContainer,
      mode: 'multiple',
    },
    fieldName: 'merchantIds',
    label: $t('platform.user.merchantAccess'),
    rules: 'selectRequired',
  },
  {
    component: 'Textarea',
    fieldName: 'remark',
    label: $t('platform.user.remark'),
  },
];

export const onlineColumns: VxeColumnGetter = () => [
  {
    title: $t('profile.loginPlatform'),
    field: 'deviceType',
  },
  {
    title: $t('profile.loginAccount'),
    field: 'userName',
  },
  {
    title: $t('profile.ipAddress'),
    field: 'ipaddr',
  },
  {
    title: $t('profile.system'),
    field: 'browser',
    slots: {
      default: ({ row }) => {
        return renderBrowserIcon(row.browser, false) as VNode;
      },
    },
  },
  {
    title: $t('profile.browser'),
    field: 'os',
    slots: {
      default: ({ row }) => {
        // Windows 10 or Windows Server 2016 太长了 分割一下 详情依旧能看到详细的
        let value = row.os;
        if (value) {
          const split = value.split(' or ');
          if (split.length === 2) {
            value = split[0];
          }
        }
        return renderOsIcon(value, false) as VNode;
      },
    },
  },
  {
    title: $t('profile.signInDate'),
    field: 'loginTime',
    slots: {
      default: ({ row }) => {
        const value = dayjs(row.loginTime).format('YYYY-MM-DD HH:mm:ss');
        return <LocalTimeTooltip value={value} />;
      },
    },
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: $t('pages.common.action'),
    width: 120,
  },
];

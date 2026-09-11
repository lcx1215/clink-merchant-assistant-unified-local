import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { preferences } from '@vben/preferences';
import { cn, getPopupContainer } from '@vben/utils';

import { PhoneOutlined } from '@ant-design/icons-vue';
import { Avatar, Tag } from 'ant-design-vue';

import { z } from '#/adapter/form';
import { countryOptionsWithFlag } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';
import { merchantNamePattern } from '#/views/settings/merchant/data';
// import dayjs from 'dayjs';

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'tenantId',
    label: '租户编号',
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: '租户名称',
  },
  {
    component: 'Input',
    fieldName: 'nickName',
    label: '联系人',
  },
];

export const columns: VxeGridProps['columns'] = [
  // { type: 'checkbox', width: 50 },
  { type: 'expand', width: 50, slots: { content: 'expand_content' } },
  {
    title: '租户编号',
    field: 'tenantId',
  },
  {
    title: '租户名称',
    field: 'name',
  },
  {
    title: '负责人姓名',
    field: 'contactUserName',
    formatter: ({ row }) => row?.ownerInfo?.nickName || '-',
  },
  {
    title: '负责人电话',
    field: 'contactPhone',
    formatter: ({ row }) => row?.ownerInfo?.phonenumber || '-',
  },
  {
    title: '负责人邮箱',
    field: 'email',
    formatter: ({ row }) => row?.ownerInfo?.email || '-',
  },
  {
    title: '开户类型',
    field: 'accountType',
    formatter: ({ row }) => {
      // 兼容后端可能的字段位置：accountType / entity.accountType
      const type = row?.accountType ?? row?.entity?.accountType;
      if (type === 'personal' || type === 'individual') {
        return $t('kyb.accountType.individualTitle');
      }
      if (type === 'corporate' || type === 'company') {
        return $t('kyb.accountType.companyTitle');
      }
      return '-';
    },
  },
  // {
  //   title: '到期时间',
  //   field: 'expireTime',
  //   formatter: ({ cellValue }) => {
  //     if (!cellValue) {
  //       return '无期限';
  //     }
  //     return cellValue;
  //   },
  // },
  {
    title: '租户状态',
    field: 'status',
    slots: { default: 'status' },
  },
  {
    field: 'action',
    fixed: 'right',
    slots: { default: 'action' },
    title: '操作',
    width: 'auto',
  },
];

// const defaultExpireTime = dayjs()
//   .add(365, 'days')
//   .startOf('day')
//   .format('YYYY-MM-DD HH:mm:ss');

export const drawerSchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    dependencies: {
      show: () => false,
      triggerFields: [''],
    },
    fieldName: 'tenantId',
    label: 'tenantId',
  },
  {
    component: 'Divider',
    componentProps: {
      orientation: 'center',
    },
    fieldName: 'divider1',
    labelClass: 'w-0',
    renderComponentContent: () => ({
      default: () => '基本信息',
    }),
  },
  {
    component: 'Input',
    fieldName: 'name',
    label: '租户名称',
    rules: 'required',
    componentProps: {
      maxlength: 100,
      showCount: true,
    },
  },
  {
    component: 'Select',
    fieldName: 'ownerId',
    label: '负责人姓名',
    rules: 'selectRequired',
    componentProps: {
      getPopupContainer,
    },
    renderComponentContent: () => {
      return {
        option: (option: any) => (
          <div class={cn('flex items-center gap-2')}>
            <Avatar
              class="shrink-0"
              src={option.raw?.avatar ?? preferences.app.defaultAvatar}
            />
            <div class={cn('flex flex-col')}>
              <div class={cn('flex items-center gap-2', 'leading-normal')}>
                <span>{option.label}</span>
                {option.raw?.phonenumber && (
                  <span class={'text-[12px] text-[#1a1a1a99]'}>
                    <PhoneOutlined /> {option.raw?.phonenumber || '-'}
                  </span>
                )}
                {option.disabled && (
                  <Tag color="error">{$t('pages.common.disabled')}</Tag>
                )}
              </div>
              <span class={'text-[13px] text-[#1a1a1a99]'}>
                {option.raw?.email || '-'}
              </span>
            </div>
          </div>
        ),
      };
    },
    dependencies: {
      if: (values) => values?.tenantId,
      triggerFields: ['tenantId'],
      componentProps: (model) => {
        return {
          // 选择联系人时 同步更新 联系电话 负责人姓名 邮箱
          onSelect: (_v: any, option: any) => {
            const { phonenumber, email } = option.raw ?? {};
            model.contactPhone = phonenumber ?? '-';
            model.email = email;
          },
        };
      },
    },
  },
  {
    component: 'Input',
    fieldName: 'contactPhone',
    label: '负责人电话',
    // rules: 'required',
    dependencies: {
      triggerFields: ['tenantId'],
      // 编辑时 不校验 新增时校验
      rules: (model) => (model?.tenantId ? null : 'required'),
    },
    componentProps: {
      maxlength: 15,
      showCount: true,
    },
  },
  {
    component: 'Input',
    fieldName: 'contactUserName',
    label: '负责人姓名',
    // rules: 'required',
    dependencies: {
      if: (values) => !values?.tenantId,
      triggerFields: ['tenantId'],
      // 编辑时 不校验 新增时校验
      rules: (model) => (model?.tenantId ? null : 'required'),
    },
    componentProps: {
      maxlength: 30,
      showCount: true,
    },
  },
  {
    component: 'Input',
    fieldName: 'email',
    label: '负责人邮箱',
    // rules: z.string().email(),
    dependencies: {
      triggerFields: ['tenantId'],
      // 编辑时 不校验 新增时校验
      rules: (model) => (model?.tenantId ? null : z.string().email()),
    },
    componentProps: {
      maxlength: 50,
      showCount: true,
    },
  },
  {
    component: 'Divider',
    componentProps: {
      orientation: 'center',
    },
    fieldName: 'divider_1',
    labelClass: 'w-0',
    renderComponentContent: () => ({
      default: () => '签约信息',
    }),
    // dependencies: {
    //   if: (values) => !values?.tenantId,
    //   triggerFields: ['tenantId'],
    // },
  },
  {
    component: 'Select',
    fieldName: 'platformCode',
    label: '签约主体',
    rules: 'required',
    componentProps: {
      getPopupContainer,
    },
    dependencies: {
      disabled: (values) => !!values?.tenantId,
      triggerFields: ['tenantId'],
    },
    formItemClass: 'items-baseline',
  },

  {
    component: 'Divider',
    componentProps: {
      orientation: 'center',
    },
    fieldName: 'divider3',
    labelClass: 'w-0',
    renderComponentContent: () => ({
      default: () => '商户号信息',
    }),
    dependencies: {
      if: (values) => !values?.tenantId,
      triggerFields: ['tenantId'],
    },
  },
  {
    component: 'Input',
    fieldName: 'merchantName',
    label: '商户号名称',
    // 只能为字符+空格
    rules: z
      .string()
      .min(1, $t('ui.formRules.required'))
      .regex(merchantNamePattern, $t('settings.merchant.nameRule')),
    dependencies: {
      if: (values) => !values?.tenantId,
      triggerFields: ['tenantId'],
    },
    componentProps: {
      maxlength: 30,
      showCount: true,
    },
  },
  {
    component: 'Divider',
    componentProps: {
      orientation: 'center',
    },
    fieldName: 'divider4',
    labelClass: 'w-0',
    renderComponentContent: () => ({
      default: () => '企业信息',
    }),
  },
  {
    component: 'Select',
    fieldName: 'entity.contractType',
    label: '合同类型',
    rules: 'selectRequired',
    componentProps: () => {
      return {
        getPopupContainer,
        options: getDictOptions(DictEnum.contract_type),
      };
    },
  },
  {
    component: 'Input',
    fieldName: 'entity.entityName',
    componentProps: {
      maxlength: 30,
      showCount: true,
    },
    label: '企业名称',
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'entity.address',
    label: '企业地址',
    rules: 'required',
    componentProps: {
      maxlength: 200,
      showCount: true,
    },
  },
  {
    component: 'Input',
    fieldName: 'entity.licenseNumber',
    label: '企业代码',
    rules: 'required',
    componentProps: {
      maxlength: 30,
      showCount: true,
    },
  },
  {
    component: 'Input',
    fieldName: 'entity.taxNumber',
    label: '企业税务号',
    rules: 'required',
    componentProps: {
      maxlength: 50,
      showCount: true,
    },
  },
  {
    component: 'Textarea',
    fieldName: 'entity.intro',
    formItemClass: 'items-start',
    label: '企业介绍',
    rules: 'required',
    componentProps: {
      maxlength: 200,
      showCount: true,
    },
  },
  {
    component: 'Select',
    componentProps: {
      class: 'w-full',
      options: countryOptionsWithFlag(),
      fieldNames: { label: 'labelWithFlag' },
      showSearch: true,
      optionFilterProp: 'label',
      getPopupContainer,
    },
    fieldName: 'entity.countryCode',
    label: '企业注册地区',
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'entity.domain',
    label: '官网',
    rules: 'required',
    componentProps: {
      maxlength: 200,
      showCount: true,
    },
  },
  {
    component: 'Textarea',
    fieldName: 'entity.remark',
    formItemClass: 'items-start',
    label: '备注',
    componentProps: {
      maxlength: 200,
      showCount: true,
    },
  },
];

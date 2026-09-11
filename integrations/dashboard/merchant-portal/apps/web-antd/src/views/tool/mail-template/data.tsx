import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';

export const columns: VxeGridProps['columns'] = [
  {
    field: 'templateName',
    title: '模板名称',
  },
  {
    field: 'createTime',
    title: '创建日期',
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
    fieldName: 'templateName',
    label: '模板名称',
    // rules: z
    //   .string()
    //   .regex(/^[\w-]+$/, '邮件模板主题只能包含字母、数字、下划线、中划线'),
    rules: 'required',
  },
  {
    component: 'Input',
    fieldName: 'subject',
    label: '邮件模板主题',
    // rules: z
    //   .string()
    //   .regex(/^[\w-]+$/, '邮件模板主题只能包含字母、数字、下划线、中划线'),
    rules: 'required',
  },
  {
    component: 'Textarea',
    fieldName: 'htmlTemplate',
    label: 'html模板',
    componentProps: {
      rows: 10,
    },
  },
  {
    component: 'Textarea',
    fieldName: 'textTemplate',
    label: 'text模板',
  },
];

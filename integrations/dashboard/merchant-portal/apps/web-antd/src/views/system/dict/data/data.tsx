import type { FormSchemaGetter } from '#/adapter/form';
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { DictData } from '#/api/system/dict/dict-data-model';

import { renderDictTag } from '#/utils/render';

export const dictLanguageOptions = [
  { label: '中文', value: 'zh' },
  { label: 'English', value: 'en' },
];

function getLanguageLabel(value: string) {
  return (
    dictLanguageOptions.find((item) => item.value === value)?.label ?? value
  );
}

export const querySchema: FormSchemaGetter = () => [
  {
    component: 'Input',
    fieldName: 'dictLabel',
    label: '字典标签',
  },
];

export const columns: VxeGridProps['columns'] = [
  { type: 'checkbox', width: 60 },
  {
    title: '字典标签',
    field: 'cssClass',
    minWidth: 150,
    slots: {
      default: ({ row }) => {
        const { dictLanguageListData } = row as DictData;

        const dictDataList = dictLanguageListData.map((item) => ({
          ...row,
          dictLabel: item.label ?? '-',
          language: item.language ?? '-',
        }));

        return (
          <div class="flex flex-col gap-2">
            {dictDataList.map((item) => (
              <div class="flex items-center gap-1" key={item.label}>
                <span class="w-[70px] shrink-0">
                  {getLanguageLabel(item.language)}:{' '}
                </span>
                <span style={{ wordBreak: 'break-word' }}>
                  {renderDictTag(item.dictValue, [item])}
                </span>
              </div>
            ))}
          </div>
        );
      },
    },
  },
  {
    title: '键值',
    field: 'dictValue',
  },
  {
    title: '排序',
    field: 'dictSort',
  },
  // {
  //   title: '备注',
  //   field: 'remark',
  // },
  // {
  //   title: '创建时间',
  //   field: 'createTime',
  // },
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
    fieldName: 'dictId',
  },
  {
    component: 'Input',
    componentProps: {
      disabled: true,
    },
    fieldName: 'dictType',
    label: '字典类型',
  },
  {
    component: 'Input',
    fieldName: 'listClass',
    label: '标签样式',
  },
  {
    component: 'Input',
    fieldName: 'dictValue',
    label: '数据键值',
    rules: 'required',
  },
  {
    component: 'Textarea',
    componentProps: {
      placeholder: '可使用tailwind类名 如bg-blue w-full h-full等',
    },
    fieldName: 'cssClass',
    formItemClass: 'items-start',
    help: '标签的css样式, 可添加已经编译的css类名',
    label: 'css类名',
  },
  {
    component: 'InputNumber',
    fieldName: 'dictSort',
    label: '显示排序',
    rules: 'required',
  },
  {
    component: 'Textarea',
    fieldName: 'remark',
    formItemClass: 'items-start',
    label: '备注',
  },
];

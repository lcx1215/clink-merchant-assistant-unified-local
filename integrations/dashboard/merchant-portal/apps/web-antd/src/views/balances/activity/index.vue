<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { computed } from 'vue';
import { useRouter } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { RangePicker, Select } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { getActivityList } from '#/api/system/balance';
import { ClearFilter, SearchPopover, useSearchForm } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { columns } from './data';

interface FormValues {
  currency?: string;
  type?: string;
  // created?: string;
  // availableOn?: string;
  createdDate: [string, string] | undefined;
  availableOnDate: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormValues = {
  currency: undefined,
  type: undefined,
  createdDate: undefined,
  availableOnDate: undefined,
};

const { formValues, submitFormValues, handleFormReset, handleFormSubmit } =
  useSearchForm({
    initialValues: defaultValues,
    onSubmit: () => tableApi.reload(),
    afterSubmit: () => tableApi.reload(),
    fieldMappingTime: [
      [
        'createdDate',
        ['createdBeginTime', 'createdEndTime'],
        ['YYYY-MM-DD', 'YYYY-MM-DD'],
      ],
      [
        'availableOnDate',
        ['availableOnBeginTime', 'availableOnEndTime'],
        ['YYYY-MM-DD', 'YYYY-MM-DD'],
      ],
    ],
  });

const gridOptions: VxeGridProps = {
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await getActivityList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    // keyField: 'activityId',
  },
  align: 'left',
  showOverflow: false,
  rowClassName: 'hover:cursor-pointer',
};

const router = useRouter();
type VbenVxeGridOptions = Parameters<typeof useVbenVxeGrid>[0];
const gridEvents: VbenVxeGridOptions['gridEvents'] = {
  cellClick: ({ row }) => {
    const { activityId } = row;
    if (!activityId) {
      return;
    }
    router.push(`transactions/details/${activityId}`);
  },
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents,
} as VbenVxeGridOptions);

const currencyOptions = getDictOptions(DictEnum.currency_type);
function currencyOptionsFormatter(v: string) {
  return currencyOptions.find((item) => item.value === v)?.label ?? '';
}
// eslint报错 实际无意义
currencyOptionsFormatter('');

const activityTypeOptions = getDictOptions(DictEnum.activity_type);
function activityTypeOptionsFormatter(v: string) {
  return activityTypeOptions.find((item) => item.value === v)?.label ?? '';
}

function handleFieldHide(field: keyof FormValues) {
  // 没有设置值
  // if (!submitFormValues.value.paymentCurrency) {
  //   formValues.value.paymentCurrency = undefined;
  //   return;
  // }
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}

const dateComputed = computed(() => {
  if (
    submitFormValues.value.createdBeginTime &&
    submitFormValues.value.createdEndTime
  ) {
    return [
      submitFormValues.value.createdBeginTime,
      submitFormValues.value.createdEndTime,
    ];
  }
  return undefined;
});

const dateComputed2 = computed(() => {
  if (
    submitFormValues.value.availableOnBeginTime &&
    submitFormValues.value.availableOnEndTime
  ) {
    return [
      submitFormValues.value.availableOnBeginTime,
      submitFormValues.value.availableOnEndTime,
    ];
  }
  return undefined;
});

function dateFormatter(v: [string, string]) {
  if (!v) {
    return '';
  }
  return v.join(' - ');
}
</script>

<template>
  <div class="flex flex-col">
    <BasicTable class="h-[calc(100vh-190px)]">
      <template #toolbar-actions>
        <div class="flex flex-wrap items-center gap-2">
          <SearchPopover
            :field-name="$t('balance.type')"
            v-model:value="formValues.type"
            :show-condition="() => !!formValues.type"
            @hide="() => handleFieldHide('type')"
            :formatter="activityTypeOptionsFormatter"
            @submit="handleFormSubmit"
          >
            <Select
              :options="activityTypeOptions"
              allow-clear
              v-model:value="formValues.type"
              class="w-full"
              :placeholder="$t('ui.formRules.selectRequired')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('balance.createDate')"
            v-model:value="dateComputed"
            :show-condition="() => !!dateComputed"
            :formatter="dateFormatter"
            @submit="handleFormSubmit"
          >
            <RangePicker v-model:value="formValues.createdDate" allow-clear />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('balance.available')"
            v-model:value="dateComputed2"
            :show-condition="() => !!dateComputed2"
            :formatter="dateFormatter"
            @submit="handleFormSubmit"
          >
            <RangePicker
              v-model:value="formValues.availableOnDate"
              allow-clear
            />
          </SearchPopover>
          <ClearFilter @click="handleFormReset" />
        </div>
      </template>
    </BasicTable>
  </div>
</template>

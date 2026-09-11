<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { PageQuery } from '#/api/common';
import type { OperationLog } from '#/api/monitor/operlog/model';
import type { AuditType } from '#/api/settings/audit/model';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import {
  Input,
  InputSearch,
  message,
  RangePicker,
  Select,
  Space,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import { cloneDeep, pickBy } from 'lodash-es';

import { addSortParams, useVbenVxeGrid } from '#/adapter/vxe-table';
import { operLogExport, operLogList } from '#/api/settings/audit/operation-log';
import { ClearFilter, SearchPopover } from '#/components/table';
import { getDictOptions } from '#/utils/dict';
import { commonDownloadExcel } from '#/utils/file/download';

import { columns, operationStatusOptions } from './data';
import operationPreviewDrawer from './operation-preview-drawer.vue';

const props = withDefaults(defineProps<{ type?: AuditType }>(), {
  type: 'system',
});

interface FormVales {
  /**
   * resourceId
   */
  resourceId: string;
  /**
   * 服务模块名称 options
   */
  serviceModule: string | undefined;
  /**
   * 操作人 input
   */
  operatorName: string;
  /**
   * 操作类型 options
   */
  businessType: string | undefined;
  /**
   * ip信息 Input
   */
  ipAddress: string;
  /**
   * 状态 本地options
   */
  statusCode: string | undefined;
  /**
   * 时间范围 range
   */
  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  resourceId: '',
  serviceModule: undefined,
  operatorName: '',
  businessType: undefined,
  ipAddress: '',
  statusCode: undefined,
  date: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});

const gridOptions: VxeGridProps<OperationLog> = {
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
      query: async ({ page, sorts }) => {
        const params: PageQuery = {
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        };
        // 添加排序参数
        addSortParams(params, sorts);
        return await operLogList(props.type, params);
      },
    },
  },
  rowConfig: {
    keyField: 'operateId',
  },
  cellConfig: {
    height: 'auto' as any,
  },
  sortConfig: {
    // 远程排序
    remote: true,
    // 支持多字段排序 默认关闭
    multiple: true,
  },
  showOverflow: false,
  id: 'monitor-operlog-index',
};

const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    // 排序 重新请求接口
    sortChange: () => tableApi.query(),
  },
});

const [OperationPreviewDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: operationPreviewDrawer,
});

/**
 * 预览
 * @param record 操作日志记录
 */
function handlePreview(record: OperationLog) {
  drawerApi.setData({ record });
  drawerApi.open();
}

function handleDownloadExcel() {
  const data: any = cloneDeep(formValues.value);

  // 格式化区间参数
  if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
    data.params = {
      beginTime: dayjs(formValues.value.date[0]).format('YYYY-MM-DD'),
      endTime: dayjs(formValues.value.date[1]).format('YYYY-MM-DD'),
    };
  }

  // 过滤空参数 空参数会导致查询结果异常
  const filterParams: any = pickBy(data, (value) => !!value);
  Reflect.deleteProperty(filterParams, 'date');

  commonDownloadExcel(
    operLogExport,
    $t('settings.audit.operationLogs'),
    filterParams,
  );
}

async function handleFormSubmit() {
  // 限制只能为12位的id 只判断在已经输入的情况 即第一个判断
  if (formValues.value.resourceId && formValues.value.resourceId.length < 12) {
    message.warning($t('settings.audit.resourceIdLimitTip'));
    return;
  }
  submitFormValues.value = cloneDeep(formValues.value);

  // 格式化日期区间参数
  if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
    submitFormValues.value.params = {
      beginTime: dayjs(formValues.value.date[0]).format('YYYY-MM-DD'),
      endTime: dayjs(formValues.value.date[1]).format('YYYY-MM-DD'),
    };
  }

  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(submitFormValues.value, (value) => !!value);
  submitFormValues.value = filterParams as any;
  Reflect.deleteProperty(filterParams, 'date');
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

function handleFieldHide(field: keyof FormVales) {
  // 提交数据和当前数据不一致 设置为相同的数据
  // 适用于输入了但没有点击提交的情况 直接关闭弹窗
  if (submitFormValues.value[field] !== formValues.value[field]) {
    formValues.value[field] = submitFormValues.value[field];
  }
}

const dateComputed = computed(() => {
  if (submitFormValues.value.params) {
    const { beginTime, endTime } = submitFormValues.value.params;
    return [beginTime, endTime];
  }
  return undefined;
});
function dateFormatter(v: [string, string]) {
  if (!v) {
    return '';
  }
  return v.join(' - ');
}

const moduleOptions = getDictOptions(DictEnum.sys_log_service_module);
function moduleFormatter(v: string) {
  if (!v) {
    return '';
  }
  const option = moduleOptions.find((item) => item.dictValue === v);
  return option?.label || '';
}

const typeoptions = getDictOptions(DictEnum.sys_log_business_type);
function typeFormatter(v: string) {
  if (!v) {
    return '';
  }
  const option = typeoptions.find((item) => item.dictValue === v);
  return option?.label || '';
}

function statusFormatter(v: string) {
  if (!v) {
    return '';
  }
  const option = operationStatusOptions.find((item) => item.value === v);
  return option?.label || '';
}
</script>

<template>
  <div class="h-[calc(100vh-200px)]">
    <BasicTable>
      <template #toolbar-actions>
        <div class="flex w-full flex-wrap items-center gap-2">
          <InputSearch
            v-model:value="formValues.resourceId"
            class="w-[260px]"
            allow-clear
            placeholder="Resource ID"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('settings.audit.module')"
            v-model:value="formValues.serviceModule"
            :show-condition="() => !!formValues.serviceModule"
            :formatter="moduleFormatter"
            @hide="() => handleFieldHide('serviceModule')"
            @submit="handleFormSubmit"
          >
            <Select
              :placeholder="$t('ui.formRules.selectRequired')"
              :options="moduleOptions"
              allow-clear
              v-model:value="formValues.serviceModule"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.audit.operator')"
            v-model:value="formValues.operatorName"
            :show-condition="() => !!formValues.operatorName"
            @hide="() => handleFieldHide('operatorName')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.operatorName"
              allow-clear
              class="w-full"
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.audit.operationType')"
            v-model:value="formValues.businessType"
            :show-condition="() => !!formValues.businessType"
            :formatter="typeFormatter"
            @hide="() => handleFieldHide('businessType')"
            @submit="handleFormSubmit"
          >
            <Select
              :placeholder="$t('ui.formRules.selectRequired')"
              :options="typeoptions"
              allow-clear
              v-model:value="formValues.businessType"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.audit.ipAddress')"
            v-model:value="formValues.ipAddress"
            :show-condition="() => !!formValues.ipAddress"
            @hide="() => handleFieldHide('ipAddress')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.ipAddress"
              allow-clear
              class="w-full"
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('pages.common.status')"
            v-model:value="formValues.statusCode"
            :show-condition="() => !!formValues.statusCode"
            :formatter="statusFormatter"
            @hide="() => handleFieldHide('statusCode')"
            @submit="handleFormSubmit"
          >
            <Select
              :placeholder="$t('ui.formRules.selectRequired')"
              :options="operationStatusOptions"
              allow-clear
              v-model:value="formValues.statusCode"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('settings.audit.date')"
            v-model:value="dateComputed"
            :show-condition="() => !!dateComputed"
            :formatter="dateFormatter"
            @submit="handleFormSubmit"
          >
            <RangePicker v-model:value="formValues.date" allow-clear />
          </SearchPopover>
          <ClearFilter @click="handleReset" />
        </div>
      </template>
      <template #toolbar-tools>
        <Space>
          <a-button
            v-access:code="['monitor:operationLog:export']"
            @click="handleDownloadExcel"
          >
            {{ $t('pages.common.export') }}
          </a-button>
        </Space>
      </template>
      <template #action="{ row }">
        <ghost-button @click.stop="handlePreview(row)">
          {{ $t('pages.common.preview') }}
        </ghost-button>
      </template>
    </BasicTable>
    <OperationPreviewDrawer />
  </div>
</template>

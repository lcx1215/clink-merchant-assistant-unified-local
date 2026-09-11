<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';
import type { AuditType } from '#/api/settings/audit/model';

import { computed, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Input, InputSearch, RangePicker, Select, Space } from 'ant-design-vue';
import dayjs from 'dayjs';
import { cloneDeep, pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import {
  loginInfoExport,
  loginInfoList,
  userUnlock,
} from '#/api/settings/audit/login-logs';
import { ClearFilter, SearchPopover } from '#/components/table';
import { getDictOptions } from '#/utils/dict';
import { commonDownloadExcel } from '#/utils/file/download';

import { columns } from './data';

const props = withDefaults(defineProps<{ type?: AuditType }>(), {
  type: 'system',
});

interface FormVales {
  /**
   * 账号 input
   */
  userName: string;
  /**
   * ip信息 input
   */
  ipaddr: string;
  /**
   * 登录状态 select
   */
  status: string | undefined;
  /**
   * 日期区间查询
   */
  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  userName: '',
  ipaddr: '',
  status: undefined,
  date: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});

const gridOptions: VxeGridProps = {
  radioConfig: {
    trigger: 'row',
  },
  columns: columns(),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        return await loginInfoList(props.type, {
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'infoId',
  },
  cellClassName: 'cursor-pointer',
  id: 'monitor-logininfo-index',
};

const canUnlock = ref(false);
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    radioChange: (e) => {
      const record = e.$grid.getRadioRecord();
      canUnlock.value = record!.status === '1';
    },
  },
});

async function handleUnlock() {
  const record = tableApi.grid.getRadioRecord();
  const { userName } = record;
  await userUnlock(userName);
  await tableApi.query();
  canUnlock.value = false;
  tableApi.grid.clearRadioRow();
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
    loginInfoExport,
    $t('settings.audit.loginLogs'),
    filterParams,
  );
}

async function handleFormSubmit() {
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

const statusOptions = getDictOptions(DictEnum.SYS_COMMON_STATUS);
function statusFormatter(v: string) {
  return statusOptions.find((item) => item.value === v)?.label ?? '';
}
</script>

<template>
  <div class="h-[calc(100vh-200px)]">
    <BasicTable>
      <template #toolbar-actions>
        <div class="flex w-full items-center gap-2">
          <InputSearch
            v-model:value="formValues.userName"
            class="w-[260px]"
            allow-clear
            :placeholder="$t('settings.audit.userAccount')"
            @search="handleFormSubmit"
          />
          <SearchPopover
            :field-name="$t('settings.audit.ipAddress')"
            v-model:value="formValues.ipaddr"
            :show-condition="() => !!formValues.ipaddr"
            @hide="() => handleFieldHide('ipaddr')"
            @submit="handleFormSubmit"
          >
            <Input
              v-model:value="formValues.ipaddr"
              allow-clear
              class="w-full"
              :placeholder="$t('ui.formRules.required')"
            />
          </SearchPopover>
          <SearchPopover
            :field-name="$t('pages.common.status')"
            v-model:value="formValues.status"
            :show-condition="() => !!formValues.status"
            :formatter="statusFormatter"
            @hide="() => handleFieldHide('status')"
            @submit="handleFormSubmit"
          >
            <Select
              :placeholder="$t('ui.formRules.selectRequired')"
              :options="statusOptions"
              allow-clear
              v-model:value="formValues.status"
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
            v-access:code="['monitor:logininfo:export']"
            @click="handleDownloadExcel"
          >
            {{ $t('pages.common.export') }}
          </a-button>
          <a-button
            :disabled="!canUnlock"
            type="primary"
            v-access:code="['monitor:logininfo:unlock']"
            @click="handleUnlock"
          >
            {{ $t('pages.common.unlock') }}
          </a-button>
        </Space>
      </template>
    </BasicTable>
  </div>
</template>

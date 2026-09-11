<!-- eslint-disable eqeqeq -->
<script setup lang="ts">
import type { VxeGridProps } from '#/adapter/vxe-table';

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useAccess } from '@vben/access';
import { Page } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import {
  Input,
  InputNumber,
  InputSearch,
  message,
  RangePicker,
  Select,
  TabPane,
  Tabs,
} from 'ant-design-vue';
import dayjs from 'dayjs';
import { cloneDeep, pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { subscriptionList } from '#/api/subscription';
import { ClearFilter } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { columns } from './data';
import Settings from './settings/index.vue';
import Simulation from './simulation.vue';

interface FormVales {
  customerEmail: string;
  generalId: string;
  originalAmount: string;
  originalCurrency: string | undefined;
  status: string | undefined;
  date: [string, string] | undefined;
}

/**
 * 这里用于表单绑定
 */
const defaultValues: FormVales = {
  customerEmail: '',
  generalId: '',
  originalAmount: '',
  originalCurrency: undefined,
  status: undefined,
  date: undefined,
};
const formValues = ref<FormVales>(cloneDeep(defaultValues));

const submitFormValues = ref<Record<string, any>>({});
const searchRef = ref<HTMLElement>();
const searchHeight = ref(0);
let searchResizeObserver: ResizeObserver | undefined;
const tableHeightStyle = computed(() => {
  return `calc(100vh - ${searchHeight.value + 200}px)`;
});
function updateSearchHeight() {
  searchHeight.value = searchRef.value?.offsetHeight ?? 0;
}

onMounted(async () => {
  await nextTick();
  updateSearchHeight();
  if (searchRef.value) {
    searchResizeObserver = new ResizeObserver(updateSearchHeight);
    searchResizeObserver.observe(searchRef.value);
  }
});

onBeforeUnmount(() => {
  searchResizeObserver?.disconnect();
});

// 添加路由参数
const route = useRoute();
const routeStatus = route.query.status as string;
if (routeStatus) {
  formValues.value.status = Number(routeStatus) as unknown as string;
  submitFormValues.value.status = Number(routeStatus) as unknown as string;
}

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
        return await subscriptionList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
      },
    },
  },
  rowConfig: {
    keyField: 'id',
  },
  align: 'left',
  showOverflow: false,
  rowClassName: 'hover:cursor-pointer',
};

const router = useRouter();
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      router.push({ path: `/subscriptions/details/${row.subscriptionId}` });
    },
  },
});

async function handleFormSubmit() {
  if (
    formValues.value.customerEmail &&
    !/^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(formValues.value.customerEmail)
  ) {
    message.warning($t('pages.common.emailValidation'));
    return;
  }
  submitFormValues.value = cloneDeep(formValues.value);
  // 格式化区间参数
  if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
    submitFormValues.value.startCreateTime = dayjs(
      formValues.value.date[0],
    ).format('YYYY-MM-DD');
    submitFormValues.value.endCreateTime = dayjs(
      formValues.value.date[1],
    ).format('YYYY-MM-DD');
  }
  // 过滤空参数 空参数会导致查询结果异常
  const filterParams = pickBy(
    submitFormValues.value,
    (value) => !['', null, undefined].includes(value),
  );
  submitFormValues.value = filterParams as any;
  Reflect.deleteProperty(filterParams, 'date');
  await tableApi.reload();
}

async function handleReset() {
  formValues.value = cloneDeep(defaultValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

const currencyTypeOptions = getDictOptions(DictEnum.currency_type);

const subscriptionStatus = getDictOptions(
  DictEnum.clink_subscription_status,
  true,
);

const activeTab = ref('subscriptions');
const { hasAccessByCodes } = useAccess();
const showSimulation = computed(
  () =>
    import.meta.env.MODE !== 'production' &&
    hasAccessByCodes(['subscription:testclock:query']),
);
const showSettings = computed(() =>
  hasAccessByCodes(['subscription:renewretryplan:list']),
);
</script>

<template>
  <Page :auto-content-height="true">
    <Tabs v-model:active-key="activeTab" class="subscription-tabs">
      <TabPane
        key="subscriptions"
        :tab="$t('subscriptions.tabs.subscriptions')"
      >
        <div ref="searchRef" class="flow-root">
          <div
            class="mb-4 flex flex-wrap items-center gap-4 rounded-[6px] bg-white p-2"
          >
            <InputSearch
              v-model:value="formValues.generalId"
              allow-clear
              class="w-[360px]"
              :placeholder="$t('subscriptions.searchPlaceholder')"
              @search="handleFormSubmit"
            />
            <RangePicker
              v-model:value="formValues.date"
              allow-clear
              value-format="YYYY-MM-DD"
            />
            <Select
              v-model:value="formValues.status"
              :options="subscriptionStatus"
              allow-clear
              class="min-w-[180px] max-w-[280px]"
              :placeholder="$t('pages.common.status')"
            />
            <Input
              v-model:value="formValues.customerEmail"
              allow-clear
              class="w-[200px]"
              :placeholder="$t('subscriptions.customerEmail')"
              @press-enter="handleFormSubmit"
            />
            <InputNumber
              v-model:value="formValues.originalAmount"
              :min="0"
              :allow-clear="true"
              class="w-[140px]"
              :placeholder="$t('subscriptions.amount')"
              @press-enter="handleFormSubmit"
            />
            <Select
              v-model:value="formValues.originalCurrency"
              :options="currencyTypeOptions"
              allow-clear
              class="w-[140px]"
              :placeholder="$t('subscriptions.currency')"
            />
            <a-button type="primary" @click="handleFormSubmit">
              {{ $t('pages.common.search') }}
            </a-button>
            <ClearFilter @click="handleReset" />
          </div>
        </div>
        <BasicTable
          class="min-h-[240px]"
          :style="{ height: tableHeightStyle }"
          :table-title="$t('subscriptions.listTitle')"
        />
      </TabPane>
      <TabPane
        v-if="showSimulation"
        key="simulation"
        :tab="$t('subscriptions.tabs.simulation')"
      >
        <Simulation class="min-h-[calc(100vh-220px)]" />
      </TabPane>
      <TabPane
        v-if="showSettings"
        key="settings"
        :tab="$t('subscriptions.tabs.settings')"
      >
        <Settings class="min-h-[calc(100vh-220px)]" />
      </TabPane>
    </Tabs>
  </Page>
</template>

<style scoped>
.subscription-tabs :deep(.ant-tabs-nav) {
  padding: 0 16px;
  padding-bottom: 8px;
  margin-bottom: 16px;
  background-color: white;
}
</style>

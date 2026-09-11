<script setup lang="ts">
import type { ChangeEvent } from 'ant-design-vue/es/_util/EventInterface';
import type { Key } from 'ant-design-vue/es/_util/type';

import type { VxeGridProps } from '#/adapter/vxe-table';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { Page } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { DownOutlined, UpOutlined } from '@ant-design/icons-vue';
import { useLocalStorage } from '@vueuse/core';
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
import { cloneDeep, mapValues, pickBy } from 'lodash-es';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { orderList } from '#/api/order';
import { chanelConfigList } from '#/api/settings/chanel-config';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { ClearFilter } from '#/components/table';
import { useMerchantStore } from '#/store/merchant';
import { countryOptions } from '#/utils/country';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';
import { routeStrategyList } from '#/views/settings/merchant/setting/components/router/api/strategy';

import { columns, FILTER_TO_COLUMN_MAP } from './data';
import { useRouteQueryType } from './hooks/use-route-query-type';

interface SearchFormProps {
  generalId: string; // 通用ID
  email: string;
  startAmount: string; // 开始金额
  endAmount: string; // 结束金额
  amountType: string | undefined; // 金额条件
  paymentCurrencySet: string[] | undefined; // 币种
  paymentMethodSet: string[] | undefined; // 支付方式
  statusSet: number[] | undefined; // 状态
  lastFourCardNumber: string; // 最后四位
  date: [string, string] | undefined;
  priceType: string | undefined; // 交易模式 ONETIME/SUBSCRIPTION
  ipCountrySet: string[] | undefined; // IP国家 ISO α-2
  issuerRegionSet: string[] | undefined; // 发卡国家 ISO α-2
  channelCodeSet: string[] | undefined; // 渠道编码
  isRetry: string | undefined; // 是否重试 'true'/'false'
  flag3DS: string | undefined; // 是否触发3DS 'true'/'false'
  routingStrategyIdSet: string[] | undefined; // 命中路由策略ID
}

const defaultFormValues: SearchFormProps = {
  generalId: '', // 通用ID
  email: '',
  startAmount: '', // 金额
  endAmount: '',
  amountType: undefined, // 金额条件
  statusSet: undefined,
  date: undefined,
  paymentCurrencySet: undefined,
  paymentMethodSet: undefined,
  lastFourCardNumber: '',
  priceType: undefined,
  ipCountrySet: undefined,
  issuerRegionSet: undefined,
  channelCodeSet: undefined,
  isRetry: undefined,
  flag3DS: undefined,
  routingStrategyIdSet: undefined,
};
/**
 * 这里用于表单绑定
 */
const formValues = ref<SearchFormProps>(cloneDeep(defaultFormValues));

const submitFormValues = ref<Record<string, any>>({});

const currentTab = ref<string | undefined>(undefined);
const isFilterExpanded = useLocalStorage(
  'transaction_search_filter_expanded',
  true,
);
const searchRef = ref<HTMLElement>();
const searchHeight = ref(0);
let searchResizeObserver: ResizeObserver | undefined;
const filterToggleText = computed(() => {
  return isFilterExpanded.value
    ? $t('transaction.collapseSearch')
    : $t('transaction.expandSearch');
});
const filterBarClass = computed(() => {
  return cn(
    'filter-bar mt-3 mb-4 flex flex-wrap items-center gap-4 overflow-hidden rounded-[6px] bg-white p-2',
    isFilterExpanded.value ? 'max-h-none' : 'max-h-[48px]',
  );
});
const tableHeightStyle = computed(() => {
  return `calc(100vh - ${searchHeight.value + 120}px)`;
});
function updateSearchHeight() {
  searchHeight.value = searchRef.value?.offsetHeight ?? 0;
}
// 路由参数 切换不同状态
const route = useRoute();
const { syncRouteQueryType, watchRouteQueryType } = useRouteQueryType({
  currentTab,
  formValues,
  route,
  submitFormValues,
});
syncRouteQueryType();

const { copyText } = useCopy();

// 平台渠道固定项：表示订单走的是平台默认的 clink 渠道
const PLATFORM_CHANNEL_OPTION = { label: 'clink', value: 'clink' };
const channelOptions = ref<Array<{ label: string; value: string }>>([
  PLATFORM_CHANNEL_OPTION,
]);
const routingStrategyOptions = ref<Array<{ label: string; value: string }>>([]);

const gridOptions: VxeGridProps = {
  // 唯一 id：列设置(显隐)持久化到 localStorage 的存储键,必须存在才能开启 storage
  id: 'transaction-order-list',
  // 开启列设置持久化(仅列显隐),刷新/重进页面保留用户在「列设置」面板里的选择
  customConfig: {
    storage: { visible: true },
  },
  checkboxConfig: {
    // 高亮
    highlight: true,
    // 翻页时保留选中状态
    reserve: true,
  },
  columns: columns({
    onCopy: copyText,
    channelOptions,
  }),
  height: 'auto',
  keepSource: true,
  pagerConfig: {},
  proxyConfig: {
    ajax: {
      query: async ({ page }) => {
        const resp = await orderList({
          pageNum: page.currentPage,
          pageSize: page.pageSize,
          ...submitFormValues.value,
        });
        // 后端查询为空时可能返回 null 或 rows 为 null,这里做兜底:
        // 否则下方 rows.map 会抛错导致 query reject,vxe 不刷新数据,
        // 表格停留在旧结果/旧状态,表现为"搜了没反应"。兜底为空数组即正常展示无数据。
        const rows = resp?.rows ?? [];
        const total = resp?.total ?? 0;
        // orderId 可能重复,拼 PED ID 区分;PED ID 为 null 时退回 idx<行号>
        // (前缀避免与真实 PED ID 值碰撞)
        rows.forEach((item, index) => {
          item.rowKey = `${item.orderId}_${item.paymentExecutionDetailId ?? `idx${index}`}`;
        });
        // 仅在有数据时计算金额列宽(空数组时 Math.max(...[]) 为 -Infinity)
        if (rows.length > 0) {
          // 格式化币种后取最大字符长度
          const cashAmountList = rows.map((item) =>
            formatCurrencyAmount(item.cashAmount, item.paymentCurrency),
          );
          const maxLength = Math.max(
            ...cashAmountList.map((item) => item.length),
          );
          /**
           * 测试等宽字体大概一个为8.9px
           * 25.3右侧币种的宽度
           * 8 * 2 为左右两边的间距
           * 8 数字和币种的间距
           */
          const signleWordWidth = 8.9;
          let columnWidth = maxLength * signleWordWidth + 25.3 + 8 * 2 + 8;
          // 小于100需要补偿2px 否则会跳动
          if (columnWidth < 100) {
            columnWidth += 2;
          }
          tableApi.grid.setColumnWidth('cashAmount', `${columnWidth}px`);
        }
        return { rows, total };
      },
    },
  },
  align: 'left',
  rowConfig: {
    keyField: 'rowKey',
  },
  showOverflow: false,
  rowClassName: 'hover:cursor-pointer',
  // 右键菜单配置
  menuConfig: {
    body: {
      options: [[{ code: 'tab', name: $t('pages.common.openInNewTab') }]],
    },
  },
};

const router = useRouter();
const [BasicTable, tableApi] = useVbenVxeGrid({
  gridOptions,
  gridEvents: {
    cellClick: ({ row }) => {
      router.push(`/transactions/details/${row.orderId}`);
    },
    // 右键菜单点击事件
    menuClick: ({ menu, row }) => {
      switch (menu.code) {
        case 'tab': {
          window.open(`/transactions/details/${row.orderId}`, '_blank');
          break;
        }
      }
    },
  },
});
watchRouteQueryType(() => tableApi.reload());

async function handleFormSubmit() {
  // email校验
  if (
    formValues.value.email &&
    !/^[\w.%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(formValues.value.email)
  ) {
    message.warning($t('pages.common.emailValidation'));
    return;
  }
  // amount校验
  if (formValues.value.amountType) {
    const { amountType, startAmount, endAmount } = formValues.value;

    if (amountType) {
      const isBetween = amountType === 'BETWEEN';
      // 金额 0 是合法值,不能用 !value 判空(会把 0 当作未填导致搜索静默返回)
      const isEmpty = (v: unknown) => v === '' || v === null || v === undefined;
      const isStartAmountMissing = isEmpty(startAmount);
      const isEndAmountMissing = isBetween && isEmpty(endAmount);

      if (isStartAmountMissing || isEndAmountMissing) {
        return;
      }
    }
  }
  submitFormValues.value = cloneDeep(formValues.value);
  // string字段去除前后空格
  submitFormValues.value = mapValues(submitFormValues.value, (v) => {
    if (typeof v === 'string') {
      return v.trim();
    }
    return v;
  });

  (['isRetry', 'flag3DS'] as const).forEach((key) => {
    const v = submitFormValues.value[key];
    if (v === 'true' || v === 'false') {
      submitFormValues.value[key] = v === 'true';
    }
  });

  // 格式化区间参数
  if (formValues.value.date?.[0] && formValues.value.date?.[1]) {
    submitFormValues.value.startCreateTime = dayjs(
      formValues.value.date[0],
    ).format('YYYY-MM-DD');
    submitFormValues.value.endCreateTime = dayjs(
      formValues.value.date[1],
    ).format('YYYY-MM-DD');
    submitFormValues.value.date = undefined;
  }
  // 过滤空参数 空参数会导致查询结果异常
  // 不能使用!! 会导致状态0也被排除
  const filterParams = pickBy(submitFormValues.value, isSearchValueFilled);
  // console.log(filterParams);
  submitFormValues.value = filterParams as any;
  syncFilterColumns();
  await tableApi.reload();
}

/**
 * 按当前筛选项自动显示对应列(只 show 不 hide)
 * 列显隐已持久化到 localStorage,这里不再强制隐藏,以免覆盖用户在「列设置」里记住的选择
 */
function syncFilterColumns() {
  const grid = tableApi.grid;
  if (!grid) {
    return;
  }
  Object.entries(FILTER_TO_COLUMN_MAP).forEach(([formKey, columnField]) => {
    const hasFilter = isSearchValueFilled(submitFormValues.value[formKey]);
    if (hasFilter) {
      grid.showColumn(columnField);
    }
  });
}

function isSearchValueFilled(value: unknown) {
  if (Array.isArray(value)) {
    return value.length > 0;
  }
  return value !== '' && value !== null && value !== undefined;
}

async function handleReset() {
  formValues.value = cloneDeep(defaultFormValues);
  submitFormValues.value = {};
  await tableApi.reload();
}

const isAmountBetween = computed(
  () => formValues.value.amountType === 'BETWEEN',
);
function handleAmountTypeChange() {
  formValues.value.startAmount = '';
  formValues.value.endAmount = '';
}

/**
 * 订单类型options
 */
type Option = { label: string; value: number };
const orderStatusOptionsFull = ref<Option[]>([]);
onMounted(async () => {
  const resp = await dictDataInfo(DictEnum.clink_order_status);
  const options: Option[] = resp.map((item) => ({
    label: item.dictLabel,
    value: Number(item.dictValue),
  }));
  // 全部状态显示
  orderStatusOptionsFull.value = options;
});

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

type TabOption = { label: string; value: string };
const orderStatusOptions = ref<TabOption[]>([]);
onMounted(async () => {
  // tab显示 精简数据
  const tabDictResp = await dictDataInfo(DictEnum.order_search_tab);
  orderStatusOptions.value = tabDictResp.map((item) => ({
    label: item.dictLabel,
    value: item.dictValue,
  }));
  orderStatusOptions.value.unshift({
    label: $t('pages.common.all'),
    value: undefined as any,
  });
});

watch(isFilterExpanded, async () => {
  await nextTick();
  updateSearchHeight();
});

async function handleTabClick(tabValue: Key) {
  // console.log(tabValue);
  // 可能为undefined (全部情况)
  if (tabValue) {
    // 这里拿到的是字典值
    const value = tabValue as string;
    const statusSet = value.split(',').map(Number);
    formValues.value.statusSet = statusSet;
    submitFormValues.value.statusSet = statusSet;
  } else {
    formValues.value.statusSet = undefined;
    submitFormValues.value.statusSet = undefined;
  }
  await handleFormSubmit();
}

async function handleValidCardLastFour(e: ChangeEvent) {
  const { value = '' } = e.target;
  // 空值(用户清空)不校验
  if (!value) {
    return;
  }
  // 非纯数字 → 提示并清空
  if (!/^\d+$/.test(value)) {
    message.warning($t('transaction.numberValidation'));
    await nextTick();
    formValues.value.lastFourCardNumber = '';
  }
}

const currencyTypeOptions = getDictOptions(DictEnum.currency_type);
const methodTypeOptions = getDictOptions(DictEnum.payment_method_type);
const amountTypeOptions = getDictOptions(DictEnum.amount_type);

const countryOpts = countryOptions();

const priceTypeOptions = computed(() => [
  { label: $t('transaction.priceTypeOptions.ONETIME'), value: 'ONETIME' },
  {
    label: $t('transaction.priceTypeOptions.SUBSCRIPTION'),
    value: 'SUBSCRIPTION',
  },
]);

const booleanOptions = computed(() => [
  { label: $t('pages.common.yes'), value: 'true' },
  { label: $t('pages.common.no'), value: 'false' },
]);

const merchantStore = useMerchantStore();

// 商户切换时拉取渠道选项。
watch(
  () => merchantStore.currentMechantId,
  (merchantId) => {
    if (!merchantId) {
      channelOptions.value = [PLATFORM_CHANNEL_OPTION];
      return;
    }

    // 渠道选项:本商户已配置渠道按 channelCode 去重,附加平台默认 clink
    chanelConfigList({ merchantId })
      .then((resp) => {
        // 丢弃过期响应:请求期间用户已切到别的商户,旧响应不应覆盖当前渠道选项
        if (merchantStore.currentMechantId !== merchantId) {
          return;
        }
        const seen = new Set<string>();
        const uniqueOptions = (resp ?? [])
          .filter((item) => {
            if (!item.channelCode || seen.has(item.channelCode)) {
              return false;
            }
            seen.add(item.channelCode);
            return true;
          })
          .map((item) => ({
            label: item.channelCode,
            value: item.channelCode,
          }));
        channelOptions.value = [...uniqueOptions, PLATFORM_CHANNEL_OPTION];
      })
      .catch((error) => {
        if (merchantStore.currentMechantId !== merchantId) {
          return;
        }
        console.error('[chanelConfigList] error =', error);
        channelOptions.value = [PLATFORM_CHANNEL_OPTION];
      });
  },
  { immediate: true },
);

// 路由策略列表 — 加载状态 + 失败兜底(失败/无权限时隐藏该筛选项)
const routingStrategyLoading = ref(false);
const routingStrategyError = ref(false);
onMounted(async () => {
  routingStrategyLoading.value = true;
  try {
    const list = await routeStrategyList();
    routingStrategyOptions.value = (list ?? []).map((item) => ({
      label: item.routingStrategyName,
      value: item.routingStrategyId,
    }));
  } catch (error) {
    routingStrategyError.value = true;
    console.error('[routeStrategyList] error =', error);
  } finally {
    routingStrategyLoading.value = false;
  }
});
</script>

<template>
  <Page :auto-content-height="true">
    <div ref="searchRef" class="flow-root">
      <div
        :class="
          cn('flex items-center gap-4', 'mb-4 rounded-[6px] bg-white p-2')
        "
      >
        <InputSearch
          v-model:value="formValues.generalId"
          allow-clear
          class="w-[450px]"
          :placeholder="$t('transaction.searchPlaceholder')"
          @search="handleFormSubmit"
        />
        <!--         @change="handleFormSubmit" -->
        <Tabs
          class="flex-1"
          v-model:active-key="currentTab"
          @tab-click="handleTabClick"
        >
          <template #rightExtra>
            <a-button
              class="flex items-center gap-1"
              size="small"
              type="link"
              @click="isFilterExpanded = !isFilterExpanded"
            >
              {{ filterToggleText }}
              <UpOutlined v-if="isFilterExpanded" />
              <DownOutlined v-else />
            </a-button>
          </template>
          <TabPane
            v-for="item in orderStatusOptions"
            :key="item.value"
            :tab="item.label"
          />
        </Tabs>
      </div>
      <!-- 筛选区：按使用频次优先级排序；金额与货币放最后，搜索/清空与表格自带的刷新/放大/设置共处一行 -->
      <div :class="filterBarClass">
        <RangePicker
          v-model:value="formValues.date"
          allow-clear
          value-format="YYYY-MM-DD"
        />

        <Select
          v-model:value="formValues.statusSet"
          :options="orderStatusOptionsFull"
          allow-clear
          class="min-w-[180px] max-w-[280px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('pages.common.status')"
        />

        <Select
          v-model:value="formValues.priceType"
          :options="priceTypeOptions"
          allow-clear
          class="w-[140px]"
          :placeholder="$t('transaction.priceType')"
        />

        <Select
          v-model:value="formValues.paymentMethodSet"
          :options="methodTypeOptions"
          allow-clear
          class="min-w-[160px] max-w-[280px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.paymentType')"
        />

        <Input
          v-model:value="formValues.email"
          allow-clear
          class="w-[200px]"
          :placeholder="$t('transaction.email')"
          @press-enter="handleFormSubmit"
        />

        <Input
          v-model:value="formValues.lastFourCardNumber"
          allow-clear
          :maxlength="4"
          class="w-[140px]"
          :placeholder="$t('transaction.cardLastFour')"
          @change="handleValidCardLastFour"
          @press-enter="handleFormSubmit"
        />

        <Select
          v-model:value="formValues.channelCodeSet"
          :options="channelOptions"
          allow-clear
          class="min-w-[140px] max-w-[260px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.channel')"
        />

        <Select
          v-model:value="formValues.flag3DS"
          :options="booleanOptions"
          allow-clear
          class="w-[120px]"
          :placeholder="$t('transaction.flag3DS')"
        />

        <Select
          v-model:value="formValues.isRetry"
          :options="booleanOptions"
          allow-clear
          class="w-[120px]"
          :placeholder="$t('transaction.isRetry')"
        />

        <Select
          v-model:value="formValues.ipCountrySet"
          :options="countryOpts"
          allow-clear
          show-search
          option-filter-prop="label"
          class="min-w-[160px] max-w-[280px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.ipCountry')"
        />

        <Select
          v-model:value="formValues.issuerRegionSet"
          :options="countryOpts"
          allow-clear
          show-search
          option-filter-prop="label"
          class="min-w-[160px] max-w-[280px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.issuerRegion')"
        />

        <!-- 路由规则筛选项：加载失败/无权限时隐藏 -->
        <Select
          v-if="!routingStrategyError"
          v-model:value="formValues.routingStrategyIdSet"
          :options="routingStrategyOptions"
          :loading="routingStrategyLoading"
          allow-clear
          show-search
          option-filter-prop="label"
          class="min-w-[180px] max-w-[320px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.routingStrategy')"
        />

        <!-- 金额：条件下拉 + 输入框 横向并排（放最后，BETWEEN 展开仅在 filter-bar 内 wrap，不影响 toolbar） -->
        <Select
          v-model:value="formValues.amountType"
          :options="amountTypeOptions"
          allow-clear
          class="w-[140px]"
          :placeholder="$t('transaction.amount')"
          @change="handleAmountTypeChange"
        />
        <InputNumber
          v-if="!isAmountBetween"
          :min="0"
          v-model:value="formValues.startAmount"
          class="w-[140px]"
          :placeholder="$t('transaction.amount')"
          @press-enter="handleFormSubmit"
        />
        <template v-else>
          <InputNumber
            :min="0"
            v-model:value="formValues.startAmount"
            class="w-[120px]"
            :placeholder="$t('ui.formRules.required')"
            @press-enter="handleFormSubmit"
          />
          <span>{{ $t('transaction.and') }}</span>
          <InputNumber
            :min="0"
            v-model:value="formValues.endAmount"
            class="w-[120px]"
            :placeholder="$t('ui.formRules.required')"
            @press-enter="handleFormSubmit"
          />
        </template>

        <Select
          v-model:value="formValues.paymentCurrencySet"
          :options="currencyTypeOptions"
          allow-clear
          class="min-w-[140px] max-w-[260px]"
          mode="multiple"
          max-tag-count="responsive"
          :placeholder="$t('transaction.currency')"
        />

        <!-- Search / Clear 与筛选项同区,视觉关联强 -->
        <a-button type="primary" @click="handleFormSubmit">
          {{ $t('pages.common.search') }}
        </a-button>
        <ClearFilter @click="handleReset" />
      </div>
    </div>
    <BasicTable
      class="min-h-[240px]"
      :style="{ height: tableHeightStyle }"
      :table-title="$t('transaction.listTitle')"
    >
      <template #paymentMethodType="{ row }">
        <PaymentTypeDisplay
          :card-last-four="row.cardLastFour"
          :card-scheme="row.cardScheme"
          :payment-method-type="row.paymentMethodType"
        />
      </template>
    </BasicTable>
  </Page>
</template>

<style lang="scss" scoped>
:deep(.ant-tabs-nav) {
  margin-bottom: 0;

  &::before {
    border-bottom: none;
  }
}

:deep(.ant-tabs .ant-tabs-tab) {
  padding: 6px 0;
}
</style>

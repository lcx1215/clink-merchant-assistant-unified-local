<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { VxeGridProps } from '#/adapter/vxe-table';
import type {
  MerchantRule,
  RiskHit,
  RiskHitQuery,
  RuleAction,
} from '#/api/risk/model';

import { h, onMounted, reactive, ref } from 'vue';

import { Page, useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { Button, Card, DatePicker, Input, Select, Tag } from 'ant-design-vue';

import { useVbenVxeGrid } from '#/adapter/vxe-table';
import { hitList, ruleList } from '#/api/risk';
import { LocalTimeTooltip } from '#/components/common';

import { formatRiskTime } from '../utils';
import DetailDrawer from './detail-drawer.vue';

const ACTION_COLOR: Record<RuleAction, string> = {
  ALLOW: 'green',
  REJECT: 'red',
  REQUEST_3DS: 'orange',
};

const SOURCE_COLOR: Record<string, string> = {
  MERCHANT_RULE: 'blue',
  PLATFORM_DEFAULT: 'default',
};

const filters = reactive<RiskHitQuery>({
  ruleId: undefined,
  action: undefined,
  orderId: undefined,
  date: undefined,
});

const dateModel = ref<Dayjs | undefined>();
const ruleOptions = ref<Array<{ label: string; value: string }>>([]);

// 游标分页状态
const loading = ref(false);
const hasMore = ref(false);
const nextCursorRef = ref<string | undefined>(undefined);
// 当前页是用哪个游标加载的（undefined = 第一页）
const currentPageCursor = ref<string | undefined>(undefined);
// 前几页的起始游标栈，pop 后可回退到上一页
const cursorStack = ref<Array<string | undefined>>([]);

function getActionLabel(action: RuleAction) {
  if (action === 'ALLOW') {
    return $t('page.riskControl.action.allow');
  }
  if (action === 'REJECT') {
    return $t('page.riskControl.action.reject');
  }
  return $t('page.riskControl.action.request3ds');
}

const gridOptions: VxeGridProps = {
  height: 'auto',
  rowConfig: {
    keyField: 'paymentExecutionDetailId',
    isHover: true,
    useKey: true,
  },
  pagerConfig: { enabled: false },
  columns: [
    {
      field: 'evaluatedAt',
      title: $t('page.riskControl.hitsPage.columns.evaluatedAt'),
      width: 180,
      slots: {
        default: ({ row }: { row: RiskHit }) =>
          h(LocalTimeTooltip, { value: formatRiskTime(row.evaluatedAt) }),
      },
    },
    {
      field: 'orderId',
      title: $t('page.riskControl.hitsPage.columns.paymentExecutionDetailId'),
      minWidth: 200,
      slots: {
        default: ({ row }: { row: RiskHit }) =>
          h(
            'code',
            { class: 'font-mono' },
            row.orderId || row.paymentExecutionDetailId,
          ),
      },
    },
    {
      field: 'matchedRuleName',
      title: $t('page.riskControl.hitsPage.columns.matchedRule'),
      minWidth: 160,
    },
    {
      field: 'action',
      title: $t('page.riskControl.rulesPage.columns.action'),
      width: 130,
      slots: {
        default: ({ row }: { row: RiskHit }) => {
          if (!row.action) {
            return '-';
          }
          return h(
            Tag,
            { color: ACTION_COLOR[row.action] },
            { default: () => getActionLabel(row.action!) },
          );
        },
      },
    },
    {
      field: 'decisionSource',
      title: $t('page.riskControl.hitsPage.columns.source'),
      width: 130,
      slots: {
        default: ({ row }: { row: RiskHit }) => {
          if (!row.decisionSource) {
            return '-';
          }
          const label =
            row.decisionSource === 'MERCHANT_RULE'
              ? $t('page.riskControl.decisionSource.merchantRule')
              : $t('page.riskControl.decisionSource.platformDefault');
          return h(
            Tag,
            { color: SOURCE_COLOR[row.decisionSource] },
            { default: () => label },
          );
        },
      },
    },
    {
      field: 'orderAmount',
      title: $t('page.riskControl.hitsPage.columns.amount'),
      width: 130,
      align: 'right',
      slots: {
        default: ({ row }: { row: RiskHit }) =>
          row.orderAmount === null || row.orderAmount === undefined
            ? '-'
            : `${row.orderAmount} ${row.currency ?? ''}`,
      },
    },
    {
      field: 'billingCountry',
      title: $t('page.riskControl.hitsPage.columns.country'),
      width: 100,
    },
    {
      field: 'orderStatus',
      title: $t('page.riskControl.hitsPage.columns.orderStatus'),
      width: 130,
    },
    {
      field: 'actions',
      title: $t('page.riskControl.common.actions'),
      width: 100,
      fixed: 'right',
      slots: {
        default: ({ row }: { row: RiskHit }) =>
          h(
            'a',
            {
              class: 'text-blue-600',
              onClick: () => handleViewDetail(row),
            },
            `${$t('page.riskControl.common.actions')} →`,
          ),
      },
    },
  ],
};

const [Grid, gridApi] = useVbenVxeGrid({ gridOptions });

const [Drawer, drawerApi] = useVbenDrawer({
  connectedComponent: DetailDrawer,
});

function handleViewDetail(row: RiskHit) {
  drawerApi.setData({ row });
  drawerApi.open();
}

async function loadPage(cursor?: string) {
  loading.value = true;
  currentPageCursor.value = cursor;
  try {
    const resp = await hitList({
      ...filters,
      date: dateModel.value ? dateModel.value.format('YYYY-MM-DD') : undefined,
      size: 20,
      cursor,
    });
    await gridApi.grid.reloadData(resp.records ?? []);
    hasMore.value = resp.hasMore;
    nextCursorRef.value = resp.nextCursor;
  } finally {
    loading.value = false;
  }
}

function applyFilters() {
  cursorStack.value = [];
  loadPage(undefined);
}

function resetFilters() {
  filters.ruleId = undefined;
  filters.action = undefined;
  filters.orderId = undefined;
  filters.date = undefined;
  dateModel.value = undefined;
  cursorStack.value = [];
  loadPage(undefined);
}

function nextPage() {
  if (!hasMore.value || !nextCursorRef.value) {
    return;
  }
  cursorStack.value.push(currentPageCursor.value);
  loadPage(nextCursorRef.value);
}

function prevPage() {
  const prev = cursorStack.value.pop();
  loadPage(prev);
}

function handleDrawerReload() {
  loadPage(currentPageCursor.value);
}

// 懒加载规则下拉
async function loadRuleOptions() {
  try {
    const resp = await ruleList({ page: 1, size: 200 });
    ruleOptions.value = (resp.records ?? []).map((r: MerchantRule) => ({
      label: r.name,
      value: r.ruleId ?? '',
    }));
  } catch {
    ruleOptions.value = [];
  }
}

onMounted(() => {
  loadRuleOptions();
  loadPage(undefined);
});

const actionOptions = [
  { value: 'ALLOW', label: $t('page.riskControl.action.allow') },
  { value: 'REJECT', label: $t('page.riskControl.action.reject') },
  { value: 'REQUEST_3DS', label: $t('page.riskControl.action.request3ds') },
];
</script>

<template>
  <Page>
    <div class="container flex flex-col gap-2">
      <Card size="small" :bordered="false">
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <Select
            v-model:value="filters.ruleId"
            :placeholder="$t('page.riskControl.hitsPage.filters.rule')"
            :allow-clear="true"
            show-search
            option-filter-prop="label"
            class="w-52"
            :options="ruleOptions"
            @change="applyFilters"
          />
          <Select
            v-model:value="filters.action"
            :placeholder="$t('page.riskControl.hitsPage.filters.action')"
            :allow-clear="true"
            class="w-40"
            :options="actionOptions"
            @change="applyFilters"
          />
          <Input.Search
            v-model:value="filters.orderId"
            :placeholder="$t('page.riskControl.hitsPage.filters.orderId')"
            class="w-60"
            @search="applyFilters"
          />
          <DatePicker
            v-model:value="dateModel"
            :placeholder="$t('page.riskControl.hitsPage.filters.date')"
            format="YYYY-MM-DD"
            @change="applyFilters"
          />
          <Button @click="resetFilters">
            {{ $t('page.riskControl.hitsPage.filters.reset') }}
          </Button>
        </div>
      </Card>

      <div class="mt-2 h-[calc(100vh-260px)]">
        <Grid :loading="loading" />
      </div>

      <div class="mt-2 flex items-center gap-2">
        <Button
          :disabled="cursorStack.length === 0 || loading"
          @click="prevPage"
        >
          {{ $t('page.riskControl.hitsPage.pagination.prev') }}
        </Button>
        <Button :disabled="!hasMore || loading" @click="nextPage">
          {{ $t('page.riskControl.hitsPage.pagination.next') }}
        </Button>
      </div>

      <Drawer @reload="handleDrawerReload" />
    </div>
  </Page>
</template>

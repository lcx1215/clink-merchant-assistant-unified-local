<script setup lang="ts">
import type { TablePaginationConfig } from 'ant-design-vue';
import type { Dayjs } from 'dayjs';

import type { EchartsUIType } from '@vben/plugins/echarts';

import type {
  RiskAnalysisDisposition,
  RiskAnalysisOverview,
  RiskAnalysisQuery,
  RiskAnalysisRuleHit,
  RiskAnalysisTrend,
} from '#/api/data-insights/risk';

import { computed, nextTick, onActivated, onMounted, reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { Button, DatePicker, message, Select, Table } from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  getRiskAnalysisDispositionDistribution,
  getRiskAnalysisOverview,
  getRiskAnalysisRuleHitRanking,
  getRiskAnalysisTrend,
  getRiskRuleOptionSources,
} from '#/api/data-insights/risk';
import { $t } from '#/locales';
import { countryCodeOptions } from '#/utils/country';

import ChartPanel from '../core-metrics/components/chart-panel.vue';
import MetricCard from '../core-metrics/components/metric-card.vue';
import { insightColors, normalizeInsightDateRange } from '../shared';

defineOptions({
  name: 'DataInsightsRisk',
});

interface FilterState {
  action: string;
  country: string;
  ruleId: string;
}

const RangePicker = DatePicker.RangePicker;

const filters = reactive<FilterState>({
  action: '',
  country: '',
  ruleId: '',
});
const dateRange = ref<[Dayjs, Dayjs]>([dayjs().subtract(6, 'day'), dayjs()]);

const overview = ref<RiskAnalysisOverview>({});
const trendRows = ref<RiskAnalysisTrend[]>([]);
const ruleRows = ref<RiskAnalysisRuleHit[]>([]);
const ruleTableRows = ref<RiskAnalysisRuleHit[]>([]);
const dispositionRows = ref<RiskAnalysisDisposition[]>([]);
const riskRuleOptions = ref<{ label: string; value: string }[]>([]);
const loading = ref(false);
const ruleTableLoading = ref(false);
const rulePage = ref(1);
const rulePageSize = ref(10);
const ruleTotal = ref(0);

const trendRef = ref<EchartsUIType>();
const rankingRef = ref<EchartsUIType>();
const dispositionRef = ref<EchartsUIType>();
const { renderEcharts: renderTrend, resize: resizeTrend } =
  useEcharts(trendRef);
const { renderEcharts: renderRanking, resize: resizeRanking } =
  useEcharts(rankingRef);
const { renderEcharts: renderDisposition, resize: resizeDisposition } =
  useEcharts(dispositionRef);

const riskActionColors: Record<string, string> = {
  approve: insightColors.success,
  reject: insightColors.danger,
  request_3ds: insightColors.warning,
  review: insightColors.primary,
};
const BASE_DISPOSITION_ACTIONS = ['approve', 'request_3ds', 'reject'];
const BASE_DISPOSITION_ACTION_SET = new Set(BASE_DISPOSITION_ACTIONS);
const RULE_RANKING_CHART_SIZE = 5;

const countryOptions = countryCodeOptions();
const dispositionChartRows = computed(() => dispositionChartItems());
const additionalDispositionRows = computed(() =>
  dispositionChartRows.value.filter(
    (item) =>
      item.count > 0 &&
      !BASE_DISPOSITION_ACTION_SET.has(item.action),
  ),
);
const optionalActionMetrics = [
  {
    action: 'review',
    ruleDataIndex: 'reviewCount' as const,
    tableLabelKey: 'data-insights.risk.table.reviewCount',
    trendValue: (item: RiskAnalysisTrend) => item.reviewCount ?? 0,
  },
];
const activeOptionalActionMetrics = computed(() =>
  optionalActionMetrics.filter(({ action }) =>
    additionalDispositionRows.value.some((item) => item.action === action),
  ),
);
const actionOptions = computed(() => [
  { label: $t('data-insights.risk.filters.all'), value: '' },
  { label: $t('data-insights.risk.actions.approve'), value: 'approve' },
  { label: $t('data-insights.risk.actions.reject'), value: 'reject' },
  {
    label: $t('data-insights.risk.metrics.threeDsChallenge'),
    value: 'request_3ds',
  },
  ...additionalDispositionRows.value.map(({ action }) => ({
    label: actionLabel(action),
    value: action,
  })),
]);

const withAllOption = computed(() => ({
  countries: [
    { label: $t('data-insights.risk.filters.all'), value: '' },
    ...countryOptions,
  ],
  rules: [
    { label: $t('data-insights.risk.filters.allRules'), value: '' },
    ...riskRuleOptions.value,
  ],
}));

function updateFilterValue(key: keyof FilterState, value: unknown) {
  filters[key] =
    typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

function updateDateRange(value: unknown) {
  dateRange.value = normalizeInsightDateRange(value);
}

const rangePresets = computed(() => [
  {
    label: $t('data-insights.risk.filters.last7Days'),
    value: [dayjs().subtract(6, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.risk.filters.last14Days'),
    value: [dayjs().subtract(13, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.risk.filters.last30Days'),
    value: [dayjs().subtract(29, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.risk.filters.last90Days'),
    value: [dayjs().subtract(89, 'day'), dayjs()],
  },
]);

const ruleColumns = computed(() => [
  {
    customRender: ({ record }: { record: RiskAnalysisRuleHit }) =>
      formatRuleName(record),
    dataIndex: 'ruleName',
    key: 'ruleName',
    title: $t('data-insights.risk.table.ruleName'),
  },
  {
    dataIndex: 'evaluationCount',
    key: 'evaluationCount',
    title: $t('data-insights.risk.table.evaluationCount'),
  },
  {
    dataIndex: 'hitCount',
    key: 'hitCount',
    title: $t('data-insights.risk.table.hitCount'),
  },
  {
    customRender: ({ record }: { record: RiskAnalysisRuleHit }) =>
      formatRate(record.hitRate),
    dataIndex: 'hitRate',
    key: 'hitRate',
    title: $t('data-insights.risk.table.hitRate'),
  },
  {
    dataIndex: 'rejectCount',
    key: 'rejectCount',
    title: $t('data-insights.risk.table.rejectCount'),
  },
  {
    dataIndex: 'request3dsCount',
    key: 'request3dsCount',
    title: $t('data-insights.risk.table.request3dsCount'),
  },
  ...activeOptionalActionMetrics.value.map((metric) => ({
    dataIndex: metric.ruleDataIndex,
    key: metric.ruleDataIndex,
    title: $t(metric.tableLabelKey),
  })),
  {
    customRender: ({ record }: { record: RiskAnalysisRuleHit }) =>
      formatRate(record.threeDsPassRate),
    dataIndex: 'threeDsPassRate',
    key: 'threeDsPassRate',
    title: $t('data-insights.risk.table.threeDsPassRate'),
  },
]);

const rulePagination = computed<TablePaginationConfig>(() => ({
  current: rulePage.value,
  hideOnSinglePage: false,
  pageSize: rulePageSize.value,
  pageSizeOptions: ['10', '20', '50'],
  position: ['bottomRight'],
  showSizeChanger: true,
  showTotal: formatRulePaginationTotal,
  total: ruleTotal.value,
}));

const kpiItems = computed(() => [
  {
    accent: insightColors.primary,
    helper: $t('data-insights.risk.metrics.evaluationHelper'),
    label: $t('data-insights.risk.metrics.evaluationCount'),
    value: formatNumber(overview.value.evaluationCount),
  },
  {
    accent: insightColors.purple,
    helper: $t('data-insights.risk.metrics.hitHelper', {
      hit: formatNumber(overview.value.hitCount),
      rate: formatRate(overview.value.hitRate),
      total: formatNumber(overview.value.evaluationCount),
    }),
    label: $t('data-insights.risk.metrics.hitCount'),
    value: formatNumber(overview.value.hitCount),
  },
  {
    accent: insightColors.success,
    helper: $t('data-insights.risk.metrics.approveHelper', {
      approve: formatNumber(overview.value.approveCount),
      rate: formatRate(overview.value.approveRate),
      total: formatNumber(overview.value.evaluationCount),
    }),
    label: $t('data-insights.risk.metrics.approveCount'),
    value: formatNumber(overview.value.approveCount),
  },
  {
    accent: insightColors.danger,
    helper: $t('data-insights.risk.metrics.rejectHelper', {
      reject: formatNumber(overview.value.rejectCount),
      rate: formatRate(overview.value.rejectRate),
      total: formatNumber(overview.value.evaluationCount),
    }),
    label: $t('data-insights.risk.metrics.rejectCount'),
    value: formatNumber(overview.value.rejectCount),
  },
  {
    accent: insightColors.warning,
    helper: $t('data-insights.risk.metrics.threeDsPassHelper', {
      pass: formatNumber(overview.value.threeDsPassCount),
      rate: formatRate(overview.value.threeDsPassRate),
      total: formatNumber(overview.value.request3dsCount),
    }),
    label: $t('data-insights.risk.metrics.threeDsChallenge'),
    value: formatNumber(overview.value.request3dsCount),
  },
  ...additionalDispositionRows.value.map((item) => ({
    accent: riskActionColors[item.action] ?? insightColors.primary,
    helper: $t('data-insights.risk.metrics.actionHelper', {
      count: formatNumber(item.count),
      rate: formatRate(item.rate),
      total: formatNumber(overview.value.evaluationCount),
    }),
    label: actionLabel(item.action),
    value: formatNumber(item.count),
  })),
]);

function compactParams(params: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null,
    ),
  );
}

function buildQueryParams(): RiskAnalysisQuery {
  return compactParams({
    ...buildTimeRangeParams(),
    action: filters.action,
    country: filters.country,
    ruleId: filters.ruleId,
    timeGrain: 'day',
  });
}

function buildTimeRangeParams(): Pick<RiskAnalysisQuery, 'endTime' | 'startTime'> {
  const [startDate, endDate] = dateRange.value;
  return {
    endTime: endDate.add(1, 'day').startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    startTime: startDate.startOf('day').format('YYYY-MM-DD HH:mm:ss'),
  };
}

async function loadData() {
  loading.value = true;
  rulePage.value = 1;
  try {
    const params = buildQueryParams();
    const [
      overviewResult,
      trendResult,
      ruleTableResult,
      dispositionResult,
    ] = await Promise.all([
      getRiskAnalysisOverview(params),
      getRiskAnalysisTrend(params),
      getRiskAnalysisRuleHitRanking({
        ...params,
        pageNum: rulePage.value,
        pageSize: rulePageSize.value,
      }),
      getRiskAnalysisDispositionDistribution(params),
    ]);
    overview.value = overviewResult ?? {};
    trendRows.value = trendResult ?? [];
    const ruleTableData = ruleTableResult?.rows ?? [];
    ruleRows.value = ruleTableData.slice(0, RULE_RANKING_CHART_SIZE);
    ruleTableRows.value = ruleTableData;
    ruleTotal.value = ruleTableResult?.total ?? 0;
    dispositionRows.value = dispositionResult ?? [];
    await nextTick();
    renderTrendChart();
    renderRankingChart();
    renderDispositionChart();
  } catch (error) {
    message.error(String(error));
  } finally {
    loading.value = false;
  }
}

async function loadRuleTable() {
  ruleTableLoading.value = true;
  const params = buildQueryParams();
  try {
    const result = await getRiskAnalysisRuleHitRanking({
      ...params,
      pageNum: rulePage.value,
      pageSize: rulePageSize.value,
    });
    ruleTableRows.value = result?.rows ?? [];
    ruleTotal.value = result?.total ?? 0;
  } catch (error) {
    message.error(String(error));
  } finally {
    ruleTableLoading.value = false;
  }
}

async function loadRiskRuleOptions() {
  try {
    const options = (await getRiskRuleOptionSources())
      .filter((item) => item.ruleId)
      .map((item) => ({
        label: formatRuleOptionName(
          item.ruleName,
          item.ruleId,
          item.status,
          item.source,
        ),
        value: item.ruleId,
      }));
    riskRuleOptions.value = options;
  } catch {
    riskRuleOptions.value = [];
  }
}

function resetFilters() {
  filters.action = '';
  filters.country = '';
  filters.ruleId = '';
  dateRange.value = [dayjs().subtract(6, 'day'), dayjs()];
  void loadData();
}

function formatNumber(value?: null | number) {
  return new Intl.NumberFormat().format(value ?? 0);
}

function formatRate(value?: null | number) {
  return `${Number(value ?? 0).toFixed(2)}%`;
}

function formatRuleName(row: RiskAnalysisRuleHit) {
  return formatRuleOptionName(row.ruleName, row.ruleId, row.status, row.source);
}

function formatRuleOptionName(
  ruleName: null | string | undefined,
  ruleId: string,
  status?: null | string,
  source?: null | string,
) {
  const name = ruleName || ruleId || 'UNKNOWN';
  if (source === 'other') {
    return $t('data-insights.risk.source.other');
  }
  return status === 'deleted' ? `${name} (${$t('data-insights.risk.status.deleted')})` : name;
}

function formatRulePaginationTotal(totalRecords: number) {
  return $t('data-insights.risk.table.paginationTotal', {
    total: totalRecords.toLocaleString(),
  });
}

function truncateAxisLabel(value: string, maxLength = 14) {
  return value.length > maxLength
    ? `${value.slice(0, Math.max(0, maxLength - 3))}...`
    : value;
}

function handleRuleTableChange(page: TablePaginationConfig) {
  rulePage.value = page.current ?? 1;
  rulePageSize.value = page.pageSize ?? 10;
  void loadRuleTable();
}

function actionLabel(action: null | string = 'unknown') {
  const normalized = action ?? 'unknown';
  if (normalized === 'allow') {
    return $t('data-insights.risk.actions.approve');
  }
  if (normalized === 'request_3ds') {
    return $t('data-insights.risk.actions.request3ds');
  }
  const key = `data-insights.risk.actions.${normalized}`;
  const translated = $t(key);
  return translated === key ? normalized : translated;
}

function dispositionChartItems() {
  const counts = new Map<string, number>();
  dispositionRows.value.forEach((item) => {
    const action = item.action === 'allow' ? 'approve' : item.action;
    counts.set(action, (counts.get(action) ?? 0) + Number(item.count ?? 0));
  });
  const total = Number(overview.value.evaluationCount ?? 0);
  const toChartItem = (action: string, count: number) => ({
    action,
    count,
    rate: total === 0 ? 0 : (count * 100) / total,
  });
  const baseItems = BASE_DISPOSITION_ACTIONS.map((action) =>
    toChartItem(action, counts.get(action) ?? 0),
  );
  const additionalItems = [...counts.entries()]
    .filter(([action]) => !BASE_DISPOSITION_ACTION_SET.has(action))
    .map(([action, count]) => toChartItem(action, count));

  return [...baseItems, ...additionalItems];
}

function emptyChartOption(): Parameters<typeof renderTrend>[0] {
  return {
    grid: { bottom: 0, left: 0, right: 0, top: 0 },
    series: [],
    xAxis: { show: false, type: 'category' },
    yAxis: { show: false, type: 'value' },
  };
}

function chartBaseStyle() {
  return {
    axisLabelStyle: { color: insightColors.axisText, fontSize: 12 },
    barColor: insightColors.purple,
    lineColors: [
      insightColors.purple,
      insightColors.danger,
      insightColors.warning,
    ],
  };
}

function renderTrendChart() {
  if (trendRows.value.length === 0) {
    renderTrend(emptyChartOption());
    return;
  }
  const { axisLabelStyle, lineColors } = chartBaseStyle();
  const optionalSeries = activeOptionalActionMetrics.value.map((metric) => ({
    data: trendRows.value.map((item) => metric.trendValue(item)),
    name: actionLabel(metric.action),
    smooth: true,
    type: 'line' as const,
  }));
  renderTrend({
    color: [
      ...lineColors,
      ...activeOptionalActionMetrics.value.map(
        (metric) => riskActionColors[metric.action] ?? insightColors.primary,
      ),
    ],
    grid: { bottom: 34, left: 48, right: 24, top: 36 },
    legend: { top: 0 },
    series: [
      {
        areaStyle: { color: 'rgba(122, 90, 248, 0.12)' },
        data: trendRows.value.map((item) => item.hitCount ?? 0),
        name: $t('data-insights.risk.metrics.hitCount'),
        lineStyle: { width: 3 },
        smooth: true,
        type: 'line',
      },
      {
        data: trendRows.value.map((item) => item.rejectCount ?? 0),
        name: $t('data-insights.risk.metrics.rejectCount'),
        smooth: true,
        type: 'line',
      },
      {
        data: trendRows.value.map((item) => item.request3dsCount ?? 0),
        name: $t('data-insights.risk.metrics.request3dsCount'),
        smooth: true,
        type: 'line',
      },
      ...optionalSeries,
    ],
    tooltip: { className: 'core-metrics-tooltip', trigger: 'axis' },
    xAxis: {
      axisLabel: axisLabelStyle,
      axisLine: { lineStyle: { color: insightColors.stroke } },
      axisTick: { show: false },
      data: trendRows.value.map((item) => item.date),
      type: 'category',
    },
    yAxis: {
      axisLabel: axisLabelStyle,
      splitLine: { lineStyle: { color: insightColors.splitLine } },
      type: 'value',
    },
  });
}

function renderRankingChart() {
  if (ruleRows.value.length === 0) {
    renderRanking(emptyChartOption());
    return;
  }
  const { axisLabelStyle, barColor } = chartBaseStyle();
  const rows = [...ruleRows.value].reverse();
  renderRanking({
    color: [barColor],
    grid: { bottom: 24, left: 120, right: 24, top: 24 },
    series: [
      {
        barMaxWidth: 18,
        data: rows.map((item) => item.hitCount ?? 0),
        itemStyle: { borderRadius: 0, color: barColor },
        name: $t('data-insights.risk.table.hitCount'),
        type: 'bar',
      },
    ],
    tooltip: { className: 'core-metrics-tooltip', trigger: 'axis' },
    xAxis: {
      axisLabel: axisLabelStyle,
      axisLine: { lineStyle: { color: insightColors.stroke } },
      splitLine: { lineStyle: { color: insightColors.splitLine } },
      type: 'value',
    },
    yAxis: {
      axisLabel: {
        ...axisLabelStyle,
        formatter: (value: string) => truncateAxisLabel(value),
        overflow: 'truncate',
        width: 108,
      },
      axisLine: { lineStyle: { color: insightColors.stroke } },
      axisTick: { show: false },
      data: rows.map((item) => formatRuleName(item)),
      type: 'category',
    },
  });
}

function renderDispositionChart() {
  if (dispositionRows.value.length === 0) {
    renderDisposition(emptyChartOption());
    return;
  }
  const rows = dispositionChartItems();
  renderDisposition({
    color: rows.map((item) => riskActionColors[item.action] ?? insightColors.primary),
    legend: { orient: 'vertical', right: 0, top: 'middle' },
    series: [
      {
        avoidLabelOverlap: true,
        data: rows.map((item) => ({
          name: actionLabel(item.action),
          value: item.count ?? 0,
        })),
        label: {
          color: insightColors.axisText,
          fontSize: 11,
          formatter: '{b}\n{c} ({d}%)',
          overflow: 'truncate',
          width: 92,
        },
        labelLine: { length: 8, length2: 6 },
        radius: ['34%', '74%'],
        type: 'pie',
      },
    ],
    tooltip: {
      className: 'core-metrics-tooltip',
      formatter: '{b}: {c} ({d}%)',
      trigger: 'item',
    },
  });
}

onMounted(() => {
  void loadRiskRuleOptions();
  void loadData();
});

onActivated(() => {
  resizeTrend();
  resizeRanking();
  resizeDisposition();
});
</script>

<template>
  <Page content-class="data-insights-page">
    <div class="data-insights-shell">
      <section class="page-heading">
        <h1>{{ $t('data-insights.risk.title') }}</h1>
      </section>

      <section class="risk-filter-panel">
        <div class="filter-item">
          <span>{{ $t('data-insights.risk.filters.rule') }}</span>
          <Select
            allow-clear
            class="filter-control"
            option-filter-prop="label"
            :value="filters.ruleId"
            :options="withAllOption.rules"
            show-search
            @update:value="updateFilterValue('ruleId', $event)"
          />
        </div>
        <div class="filter-item">
          <span>{{ $t('data-insights.risk.filters.action') }}</span>
          <Select
            allow-clear
            class="filter-control"
            :value="filters.action"
            :options="actionOptions"
            @update:value="updateFilterValue('action', $event)"
          />
        </div>
        <div class="filter-item">
          <span>{{ $t('data-insights.risk.filters.country') }}</span>
          <Select
            allow-clear
            class="filter-control"
            option-filter-prop="label"
            :value="filters.country"
            :options="withAllOption.countries"
            show-search
            @update:value="updateFilterValue('country', $event)"
          />
        </div>
        <div class="filter-item date-item">
          <span>{{ $t('data-insights.risk.filters.dateRange') }}</span>
          <RangePicker
            class="date-control"
            :presets="rangePresets"
            :value="dateRange"
            @update:value="updateDateRange"
          />
        </div>
        <div class="filter-actions">
          <Button :loading="loading" type="primary" @click="loadData">
            {{ $t('data-insights.risk.filters.search') }}
          </Button>
          <Button @click="resetFilters">
            {{ $t('data-insights.risk.filters.reset') }}
          </Button>
        </div>
      </section>

      <section class="kpi-grid">
        <MetricCard
          v-for="item in kpiItems"
          :key="item.label"
          :accent="item.accent"
          :helper="item.helper"
          :label="item.label"
          :loading="loading"
          :value="item.value"
        />
      </section>

      <section class="chart-grid two-columns">
        <ChartPanel
          :empty="dispositionRows.length === 0"
          :empty-text="$t('data-insights.risk.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.risk.dispositionDistribution')"
        >
          <EchartsUI ref="dispositionRef" height="280px" width="100%" />
        </ChartPanel>
        <ChartPanel
          :empty="ruleRows.length === 0"
          :empty-text="$t('data-insights.risk.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.risk.ruleHitRanking')"
        >
          <EchartsUI ref="rankingRef" height="280px" width="100%" />
        </ChartPanel>
      </section>

      <section class="chart-grid">
        <ChartPanel
          :empty="trendRows.length === 0"
          :empty-text="$t('data-insights.risk.charts.noData')"
          height="300px"
          :pending="loading"
          :title="$t('data-insights.risk.hitTrend')"
        >
          <EchartsUI ref="trendRef" height="300px" width="100%" />
        </ChartPanel>
      </section>

      <section class="table-panel">
        <h2>{{ $t('data-insights.risk.table.title') }}</h2>
        <Table
          :columns="ruleColumns"
          :data-source="ruleTableRows"
          :loading="loading || ruleTableLoading"
          :pagination="rulePagination"
          row-key="ruleId"
          size="middle"
          @change="handleRuleTableChange"
        />
      </section>
    </div>
  </Page>
</template>

<style scoped>
:global(.data-insights-page) {
  width: 100%;
  min-height: 100%;
  padding: 14px 14px 72px;
  background:
    radial-gradient(
      circle at top right,
      rgb(255 138 61 / 8%),
      transparent 260px
    ),
    #f5f6fa;
}

.data-insights-shell {
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  max-width: 1480px;
  margin: 0 auto;
}

.page-heading h1 {
  margin: 0;
  color: #1d2939;
  font-size: 20px;
  font-weight: 700;
  line-height: 1.4;
}

.risk-filter-panel {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  align-items: end;
  justify-content: start;
  padding: 12px;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.filter-item {
  display: flex;
  align-items: stretch;
  flex-direction: column;
  flex: 0 0 auto;
  gap: 6px;
  min-width: 0;
  width: 180px;
}

.filter-item:first-child {
  width: 260px;
}

.filter-item span {
  overflow: hidden;
  color: #667085;
  font-size: 12px;
  font-weight: 600;
  line-height: 1.35;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.filter-control,
.date-control {
  width: 100%;
}

.risk-filter-panel :deep(.ant-select-selector),
.risk-filter-panel :deep(.ant-picker) {
  min-height: 32px;
  background: #f8fafc !important;
  border-color: #e4e7ec !important;
  border-radius: 6px;
}

.risk-filter-panel :deep(.ant-picker) {
  height: 32px;
  padding-top: 0;
  padding-bottom: 0;
}

.risk-filter-panel :deep(.ant-select-single .ant-select-selector) {
  align-items: center;
  height: 32px !important;
}

.risk-filter-panel :deep(.ant-select-single .ant-select-selection-item),
.risk-filter-panel :deep(.ant-select-single .ant-select-selection-placeholder) {
  display: flex;
  align-items: center;
  line-height: 30px !important;
}

.risk-filter-panel :deep(.ant-picker .ant-picker-input > input) {
  height: 30px;
  line-height: 30px;
}

.risk-filter-panel :deep(.ant-picker .ant-picker-range-separator),
.risk-filter-panel :deep(.ant-picker .ant-picker-suffix) {
  display: inline-flex;
  align-items: center;
}

.date-item {
  width: 320px;
}

.filter-actions {
  display: inline-flex;
  flex: 0 0 auto;
  gap: 8px;
  justify-content: flex-start;
}

.filter-actions :deep(.ant-btn) {
  min-width: 54px;
  height: 32px;
  border-radius: 6px;
}

.filter-actions :deep(.ant-btn-primary) {
  background: #ff8a3d;
  border-color: #ff8a3d;
  box-shadow: 0 8px 16px rgb(255 138 61 / 18%);
}

.filter-actions :deep(.ant-btn-primary:hover) {
  background: #f97316;
  border-color: #f97316;
}

.risk-filter-panel :deep(.ant-select:hover .ant-select-selector),
.risk-filter-panel :deep(.ant-picker:hover),
.risk-filter-panel :deep(.ant-select-focused .ant-select-selector),
.risk-filter-panel :deep(.ant-picker-focused) {
  border-color: #ff8a3d !important;
}

.risk-filter-panel :deep(.ant-select-focused .ant-select-selector),
.risk-filter-panel :deep(.ant-picker-focused) {
  box-shadow: 0 0 0 3px rgb(255 138 61 / 12%) !important;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 10px;
}

.chart-grid {
  display: grid;
  gap: 10px;
}

.two-columns {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.table-panel {
  padding: 14px;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.table-panel h2 {
  margin: 0 0 12px;
  color: #1d2939;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
}

.table-panel :deep(.ant-pagination) {
  margin-bottom: 0;
}

.table-panel :deep(.ant-pagination-item-active) {
  border-color: #ff8a3d;
}

.table-panel :deep(.ant-pagination-item-active a) {
  color: #ff6b35;
}

:global(.core-metrics-tooltip) {
  z-index: 3000 !important;
  max-width: min(420px, calc(100vw - 32px));
  white-space: normal;
}

@media (max-width: 1280px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .two-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 768px) {
  :global(.data-insights-page) {
    padding: 12px;
  }

  .kpi-grid,
  .two-columns {
    grid-template-columns: 1fr;
  }

  .filter-item,
  .filter-item:first-child,
  .date-item {
    width: 100%;
  }
}
</style>

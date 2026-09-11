<script setup lang="ts">
import type { TablePaginationConfig } from 'ant-design-vue';
import type { Dayjs } from 'dayjs';
import type {
  DefaultLabelFormatterCallbackParams,
  TooltipComponentFormatterCallbackParams,
} from 'echarts';

import type { EchartsUIType } from '@vben/plugins/echarts';

import type {
  RoutingAnalysisChannelSuccess,
  RoutingAnalysisOverview,
  RoutingAnalysisQuery,
  RoutingAnalysisStrategyHit,
  RoutingAnalysisTrend,
} from '#/api/data-insights/routing';

import { computed, nextTick, onActivated, onMounted, reactive, ref } from 'vue';

import { Page } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { Button, DatePicker, message, Select, Table } from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  getRoutingAnalysisChannelSuccessRate,
  getRoutingAnalysisOverview,
  getRoutingAnalysisStrategyHitDistribution,
  getRoutingAnalysisTrend,
  getRoutingStrategyOptionSources,
} from '#/api/data-insights/routing';
import { $t } from '#/locales';
import { countryCodeOptions } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';

import ChartPanel from '../core-metrics/components/chart-panel.vue';
import MetricCard from '../core-metrics/components/metric-card.vue';
import { paginateRows } from '../pagination';
import { insightColors, normalizeInsightDateRange } from '../shared';
import { getRoutingRuleOrderShareColors } from './chart-colors';

defineOptions({
  name: 'DataInsightsRouting',
});

interface FilterState {
  channel: string;
  country: string;
  routingStrategyId: string;
}

const RangePicker = DatePicker.RangePicker;

const filters = reactive<FilterState>({
  channel: '',
  country: '',
  routingStrategyId: '',
});
const dateRange = ref<[Dayjs, Dayjs]>([dayjs().subtract(6, 'day'), dayjs()]);

const overview = ref<RoutingAnalysisOverview>({});
const trendRows = ref<RoutingAnalysisTrend[]>([]);
const strategyRows = ref<RoutingAnalysisStrategyHit[]>([]);
const strategyTableRows = ref<RoutingAnalysisStrategyHit[]>([]);
const channelRows = ref<RoutingAnalysisChannelSuccess[]>([]);
const routingStrategyOptions = ref<{ label: string; value: string }[]>([]);
const loading = ref(false);
const strategyTableLoading = ref(false);
const strategyPage = ref(1);
const strategyPageSize = ref(10);
const strategyTotal = ref(0);

const shareRef = ref<EchartsUIType>();
const rateRef = ref<EchartsUIType>();
const channelRef = ref<EchartsUIType>();
const recoveryRef = ref<EchartsUIType>();
const { renderEcharts: renderShare, resize: resizeShare } =
  useEcharts(shareRef);
const { renderEcharts: renderRate, resize: resizeRate } = useEcharts(rateRef);
const { renderEcharts: renderChannel, resize: resizeChannel } =
  useEcharts(channelRef);
const { renderEcharts: renderRecovery, resize: resizeRecovery } =
  useEcharts(recoveryRef);

const channelOptions = computed(() => [
  { label: 'clink', value: 'clink' },
  ...getDictOptions(DictEnum.channel_code_type),
]);
const countryOptions = countryCodeOptions();
const routingRuleOptions = computed(() => routingStrategyOptions.value);
const strategyRowsWithData = computed(() =>
  strategyRows.value.filter((item) => Number(item.hitOrderCount ?? 0) > 0),
);
const isCompactRuleCharts = computed(
  () => strategyRowsWithData.value.length <= 6,
);

const withAllOption = computed(() => ({
  channels: [
    { label: $t('data-insights.routing.filters.all'), value: '' },
    ...channelOptions.value,
  ],
  countries: [
    { label: $t('data-insights.routing.filters.all'), value: '' },
    ...countryOptions,
  ],
  rules: [
    { label: $t('data-insights.routing.filters.allRules'), value: '' },
    ...routingRuleOptions.value,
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
    label: $t('data-insights.routing.filters.last7Days'),
    value: [dayjs().subtract(6, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.routing.filters.last14Days'),
    value: [dayjs().subtract(13, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.routing.filters.last30Days'),
    value: [dayjs().subtract(29, 'day'), dayjs()],
  },
  {
    label: $t('data-insights.routing.filters.last90Days'),
    value: [dayjs().subtract(89, 'day'), dayjs()],
  },
]);

const strategyColumns = computed(() => [
  {
    dataIndex: 'routingStrategyId',
    key: 'routingStrategyId',
    title: $t('data-insights.routing.table.ruleId'),
  },
  {
    dataIndex: 'routingStrategyName',
    key: 'routingStrategyName',
    title: $t('data-insights.routing.table.ruleName'),
  },
  {
    dataIndex: 'hitOrderCount',
    key: 'hitOrderCount',
    title: $t('data-insights.routing.table.hitOrderCount'),
  },
  {
    dataIndex: 'successOrderCount',
    key: 'successOrderCount',
    title: $t('data-insights.routing.table.successOrderCount'),
  },
  {
    customRender: ({ record }: { record: RoutingAnalysisStrategyHit }) =>
      formatRate(record.firstAttemptSuccessRate),
    dataIndex: 'firstAttemptSuccessRate',
    key: 'firstAttemptSuccessRate',
    title: $t('data-insights.routing.table.firstAttemptSuccessRate'),
  },
  {
    customRender: ({ record }: { record: RoutingAnalysisStrategyHit }) =>
      formatRate(record.secondAttemptSuccessRate),
    dataIndex: 'secondAttemptSuccessRate',
    key: 'secondAttemptSuccessRate',
    title: $t('data-insights.routing.table.secondAttemptSuccessRate'),
  },
  {
    customRender: ({ record }: { record: RoutingAnalysisStrategyHit }) =>
      formatRate(record.successRate),
    dataIndex: 'successRate',
    key: 'successRate',
    title: $t('data-insights.routing.table.successRate'),
  },
  {
    dataIndex: 'recoveredOrderCount',
    key: 'recoveredOrderCount',
    title: $t('data-insights.routing.table.recoveredOrderCount'),
  },
]);

const strategyPagination = computed<TablePaginationConfig>(() => ({
  current: strategyPage.value,
  hideOnSinglePage: false,
  pageSize: strategyPageSize.value,
  pageSizeOptions: ['10', '20', '50'],
  position: ['bottomRight'],
  showSizeChanger: true,
  showTotal: formatStrategyPaginationTotal,
  total: strategyTotal.value,
}));

const kpiItems = computed(() => [
  {
    accent: insightColors.primary,
    helper: $t('data-insights.routing.metrics.filteredScope'),
    label: $t('data-insights.routing.metrics.totalOrderCount'),
    value: formatNumber(overview.value.totalOrderCount),
  },
  {
    accent: insightColors.success,
    helper: $t('data-insights.routing.metrics.firstAttemptHelper', {
      cancel: formatNumber(overview.value.firstAttemptCancelCount),
      success: formatNumber(overview.value.firstAttemptSuccessCount),
      total: formatNumber(overview.value.firstAttemptOrderCount),
    }),
    label: $t('data-insights.routing.metrics.firstAttemptSuccessRate'),
    value: formatRate(overview.value.firstAttemptSuccessRate),
  },
  {
    accent: insightColors.warning,
    helper: $t('data-insights.routing.metrics.secondAttemptHelper', {
      cancel: formatNumber(overview.value.secondAttemptCancelCount),
      success: formatNumber(overview.value.secondAttemptSuccessCount),
      total: formatNumber(overview.value.secondAttemptOrderCount),
    }),
    label: $t('data-insights.routing.metrics.secondAttemptSuccessRate'),
    value: formatRate(overview.value.secondAttemptSuccessRate),
  },
  {
    accent: insightColors.recovery,
    helper: $t('data-insights.routing.metrics.recoveredHelper', {
      recovered: formatNumber(overview.value.recoveredOrderCount),
      total: formatNumber(overview.value.totalOrderCount),
    }),
    label: $t('data-insights.routing.metrics.recoveredOrderRate'),
    value: formatRate(overview.value.recoveredOrderRate),
  },
  {
    accent: insightColors.purple,
    helper: $t('data-insights.routing.metrics.ruleHitHelper', {
      hit: formatNumber(overview.value.ruleHitOrderCount),
      total: formatNumber(overview.value.totalOrderCount),
    }),
    label: $t('data-insights.routing.metrics.ruleHitRate'),
    value: formatRate(overview.value.ruleHitRate),
  },
]);

function compactParams(params: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null,
    ),
  );
}

function buildQueryParams(): RoutingAnalysisQuery {
  const [startDate, endDate] = dateRange.value;
  return compactParams({
    channel: filters.channel,
    country: filters.country,
    endTime: endDate.add(1, 'day').startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    routingStrategyId: filters.routingStrategyId,
    startTime: startDate.startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    timeGrain: 'day',
  });
}

async function loadData() {
  loading.value = true;
  strategyPage.value = 1;
  const params = buildQueryParams();
  try {
    const [
      overviewResult,
      trendResult,
      strategyResult,
      channelResult,
    ] = await Promise.all([
      getRoutingAnalysisOverview(params),
      getRoutingAnalysisTrend(params),
      getRoutingAnalysisStrategyHitDistribution(params),
      getRoutingAnalysisChannelSuccessRate(params),
    ]);
    overview.value = overviewResult ?? {};
    trendRows.value = trendResult ?? [];
    const strategyData = strategyResult?.rows ?? [];
    strategyRows.value = strategyData;
    strategyTableRows.value = paginateRows(
      strategyData,
      strategyPage.value,
      strategyPageSize.value,
    );
    strategyTotal.value = strategyData.length;
    channelRows.value = channelResult ?? [];
    await nextTick();
    renderShareChart();
    renderRateChart();
    renderChannelChart();
    renderRecoveryChart();
  } catch (error) {
    message.error(String(error));
  } finally {
    loading.value = false;
  }
}

async function loadStrategyTable() {
  strategyTableLoading.value = true;
  try {
    strategyTableRows.value = paginateRows(
      strategyRows.value,
      strategyPage.value,
      strategyPageSize.value,
    );
  } finally {
    strategyTableLoading.value = false;
  }
}

async function loadRoutingStrategyOptions() {
  try {
    const rows = await getRoutingStrategyOptionSources();
    routingStrategyOptions.value = (rows ?? [])
      .filter((item) => item.routingStrategyId)
      .map((item) => ({
        label: item.routingStrategyName || item.routingStrategyId,
        value: item.routingStrategyId,
      }));
  } catch {
    routingStrategyOptions.value = [];
  }
}

function resetFilters() {
  filters.channel = '';
  filters.country = '';
  filters.routingStrategyId = '';
  dateRange.value = [dayjs().subtract(6, 'day'), dayjs()];
  void loadData();
}

function formatNumber(value?: null | number) {
  return new Intl.NumberFormat().format(value ?? 0);
}

function formatRate(value?: null | number) {
  return `${Number(value ?? 0).toFixed(2)}%`;
}

function formatStrategyPaginationTotal(totalRecords: number) {
  return $t('data-insights.routing.table.paginationTotal', {
    total: totalRecords.toLocaleString(),
  });
}

function getStrategyRowKey(
  record: RoutingAnalysisStrategyHit,
  index?: number,
) {
  return `${record.routingStrategyId}-${index ?? 0}`;
}

function truncateAxisLabel(value: string, maxLength = 16) {
  return value.length > maxLength
    ? `${value.slice(0, Math.max(0, maxLength - 3))}...`
    : value;
}

function getRateChartBarWidth(ruleCount: number) {
  if (ruleCount <= 6) {
    return 22;
  }
  if (ruleCount <= 12) {
    return 16;
  }
  if (ruleCount <= 20) {
    return 12;
  }
  return 8;
}

function handleStrategyTableChange(page: TablePaginationConfig) {
  strategyPage.value = page.current ?? 1;
  strategyPageSize.value = page.pageSize ?? 10;
  void loadStrategyTable();
}

function emptyChartOption(): Parameters<typeof renderShare>[0] {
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
    axisNameStyle: {
      color: insightColors.axisText,
      fontSize: 12,
      fontWeight: 600,
    },
    firstAttemptColor: insightColors.success,
    orderBarColor: insightColors.orderBar,
    secondAttemptColor: insightColors.warning,
    successBarColor: insightColors.successSoft,
    successLineColor: insightColors.trendOrange,
  };
}

function buildRuleOrderShareRows() {
  const rows: Array<{
    itemStyle?: { color: string };
    name: string;
    value: number;
  }> = strategyRows.value.map((item) => ({
    name: item.routingStrategyName || item.routingStrategyId,
    value: Number(item.hitOrderCount ?? 0),
  }));
  const merchantRuleOrderCount = rows.reduce(
    (total, item) => total + item.value,
    0,
  );
  const totalOrderCount = Number(overview.value.totalOrderCount ?? 0);
  const otherOrderCount = Math.max(0, totalOrderCount - merchantRuleOrderCount);

  if (otherOrderCount > 0) {
    rows.push({
      itemStyle: { color: insightColors.neutral },
      name: $t('data-insights.routing.charts.otherOrders'),
      value: otherOrderCount,
    });
  }

  return rows;
}

function renderShareChart() {
  const rows = buildRuleOrderShareRows().filter(
    (item) => Number(item.value ?? 0) > 0,
  );
  if (rows.length === 0) {
    renderShare(emptyChartOption());
    return;
  }
  renderShare({
    color: getRoutingRuleOrderShareColors(rows.length),
    legend: {
      backgroundColor: '#fff',
      borderRadius: 4,
      orient: 'vertical',
      padding: [10, 12],
      right: 8,
      textStyle: {
        fontSize: 12,
      },
      top: 'middle',
      z: 10,
    },
    series: [
      {
        avoidLabelOverlap: true,
        center: ['34%', '50%'],
        data: rows,
        label: {
          color: insightColors.axisText,
          fontSize: 11,
          formatter: (params: DefaultLabelFormatterCallbackParams) =>
            Number(params.value ?? 0) > 0
              ? `${truncateAxisLabel(params.name ?? '', 18)}\n${params.value} (${params.percent}%)`
              : '',
          overflow: 'truncate',
          width: 128,
        },
        labelLayout: { hideOverlap: true },
        labelLine: { length: 8, length2: 6 },
        radius: ['32%', '68%'],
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

function renderRateChart() {
  const rows = strategyRowsWithData.value;
  if (rows.length === 0) {
    renderRate(emptyChartOption());
    return;
  }
  const { axisLabelStyle, firstAttemptColor, secondAttemptColor } =
    chartBaseStyle();
  const barWidth = getRateChartBarWidth(rows.length);
  renderRate({
    color: [firstAttemptColor, secondAttemptColor],
    grid: { bottom: 72, left: 48, right: 20, top: 38 },
    legend: { top: 0 },
    series: [
      {
        barMinHeight: 2,
        barWidth,
        data: rows.map((item) => item.firstAttemptSuccessRate ?? 0),
        itemStyle: { color: firstAttemptColor },
        name: $t('data-insights.routing.charts.firstAttemptSuccessRate'),
        type: 'bar',
      },
      {
        barMinHeight: 2,
        barWidth,
        data: rows.map((item) => item.secondAttemptSuccessRate ?? 0),
        itemStyle: { color: secondAttemptColor },
        name: $t('data-insights.routing.charts.secondAttemptSuccessRate'),
        type: 'bar',
      },
    ],
    tooltip: {
      className: 'core-metrics-tooltip',
      formatter: (params: TooltipComponentFormatterCallbackParams) => {
        const items = Array.isArray(params) ? params : [params];
        const row = rows[items[0]?.dataIndex ?? 0];
        const title = row?.routingStrategyName || row?.routingStrategyId || '';
        const firstAttemptMarker =
          items.find((item) => item.seriesIndex === 0)?.marker ?? '';
        const secondAttemptMarker =
          items.find((item) => item.seriesIndex === 1)?.marker ?? '';
        const firstAttemptDetail = $t(
          'data-insights.routing.metrics.firstAttemptHelper',
          {
            cancel: formatNumber(row?.firstAttemptCancelCount),
            success: formatNumber(row?.firstAttemptSuccessCount),
            total: formatNumber(row?.firstAttemptOrderCount),
          },
        );
        const secondAttemptDetail = $t(
          'data-insights.routing.metrics.secondAttemptHelper',
          {
            cancel: formatNumber(row?.secondAttemptCancelCount),
            success: formatNumber(row?.secondAttemptSuccessCount),
            total: formatNumber(row?.secondAttemptOrderCount),
          },
        );
        const lines = [
          `${firstAttemptMarker}${$t('data-insights.routing.charts.firstAttemptSuccessRate')}: ${formatRate(row?.firstAttemptSuccessRate)} (${firstAttemptDetail})`,
          `${secondAttemptMarker}${$t('data-insights.routing.charts.secondAttemptSuccessRate')}: ${formatRate(row?.secondAttemptSuccessRate)} (${secondAttemptDetail})`,
        ];
        return [title, ...lines].join('<br/>');
      },
      trigger: 'axis',
    },
    xAxis: {
      axisLabel: {
        ...axisLabelStyle,
        formatter: (value: string) => truncateAxisLabel(value, 10),
        interval: 'auto',
        margin: 12,
        rotate: 35,
      },
      axisLine: { lineStyle: { color: insightColors.stroke } },
      axisTick: { show: false },
      data: rows.map(
        (item) => item.routingStrategyName || item.routingStrategyId,
      ),
      type: 'category',
    },
    yAxis: {
      axisLabel: { ...axisLabelStyle, formatter: '{value}%' },
      max: 100,
      splitLine: { lineStyle: { color: insightColors.splitLine } },
      type: 'value',
    },
  });
}

function renderChannelChart() {
  if (channelRows.value.length === 0) {
    renderChannel(emptyChartOption());
    return;
  }
  const { axisLabelStyle, orderBarColor } = chartBaseStyle();
  const rows = [...channelRows.value].reverse();
  renderChannel({
    color: [orderBarColor],
    grid: { bottom: 24, left: 88, right: 24, top: 24 },
    series: [
      {
        barMaxWidth: 18,
        data: rows.map((item) => item.orderCount ?? 0),
        itemStyle: { borderRadius: 0, color: orderBarColor },
        label: {
          color: insightColors.axisText,
          formatter: ({ value }: DefaultLabelFormatterCallbackParams) =>
            formatNumber(Number(value ?? 0)),
          position: 'right',
          show: true,
        },
        name: $t('data-insights.routing.charts.orderCount'),
        type: 'bar',
      },
    ],
    tooltip: {
      className: 'core-metrics-tooltip',
      trigger: 'axis',
      valueFormatter: (value: unknown) => formatNumber(Number(value ?? 0)),
    },
    xAxis: {
      axisLabel: axisLabelStyle,
      axisLine: { lineStyle: { color: insightColors.stroke } },
      splitLine: { lineStyle: { color: insightColors.splitLine } },
      type: 'value',
    },
    yAxis: {
      axisLabel: axisLabelStyle,
      axisLine: { lineStyle: { color: insightColors.stroke } },
      axisTick: { show: false },
      data: rows.map((item) => item.channel || 'UNKNOWN'),
      type: 'category',
    },
  });
}

function renderRecoveryChart() {
  if (trendRows.value.length === 0) {
    renderRecovery(emptyChartOption());
    return;
  }
  const { axisLabelStyle, successLineColor } = chartBaseStyle();
  const maxRecoveredOrderCount = Math.max(
    0,
    ...trendRows.value.map((item) => Number(item.recoveredOrderCount ?? 0)),
  );
  const useUnitInterval = maxRecoveredOrderCount <= 10;
  renderRecovery({
    color: [successLineColor],
    grid: { bottom: 32, left: 48, right: 24, top: 26 },
    series: [
      {
        areaStyle: { color: 'rgba(255, 122, 69, 0.14)' },
        data: trendRows.value.map((item) => item.recoveredOrderCount ?? 0),
        itemStyle: { color: successLineColor },
        lineStyle: { color: successLineColor, width: 3 },
        name: $t('data-insights.routing.charts.recoveredOrderCount'),
        smooth: true,
        type: 'line',
      },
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
      axisLabel: {
        ...axisLabelStyle,
        formatter: (value: number) => formatNumber(value),
      },
      interval: useUnitInterval ? 1 : undefined,
      max: useUnitInterval ? Math.max(4, maxRecoveredOrderCount) : undefined,
      minInterval: 1,
      splitLine: { lineStyle: { color: insightColors.splitLine } },
      type: 'value',
    },
  });
}

onMounted(() => {
  void loadRoutingStrategyOptions();
  void loadData();
});

onActivated(() => {
  resizeShare();
  resizeRate();
  resizeChannel();
  resizeRecovery();
});
</script>

<template>
  <Page content-class="data-insights-page">
    <div class="data-insights-shell">
      <section class="page-heading">
        <h1>{{ $t('data-insights.routing.title') }}</h1>
      </section>

      <section class="routing-filter-panel">
        <div class="filter-item">
          <span>{{ $t('data-insights.routing.filters.routingRule') }}</span>
          <Select
            allow-clear
            class="filter-control"
            option-filter-prop="label"
            :value="filters.routingStrategyId"
            :options="withAllOption.rules"
            show-search
            @update:value="updateFilterValue('routingStrategyId', $event)"
          />
        </div>
        <div class="filter-item">
          <span>{{ $t('data-insights.routing.filters.channel') }}</span>
          <Select
            allow-clear
            class="filter-control"
            :value="filters.channel"
            :options="withAllOption.channels"
            @update:value="updateFilterValue('channel', $event)"
          />
        </div>
        <div class="filter-item">
          <span>{{ $t('data-insights.routing.filters.country') }}</span>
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
          <span>{{ $t('data-insights.routing.filters.dateRange') }}</span>
          <RangePicker
            class="date-control"
            :presets="rangePresets"
            :value="dateRange"
            @update:value="updateDateRange"
          />
        </div>
        <div class="filter-actions">
          <Button :loading="loading" type="primary" @click="loadData">
            {{ $t('data-insights.routing.filters.search') }}
          </Button>
          <Button @click="resetFilters">
            {{ $t('data-insights.routing.filters.reset') }}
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

      <section
        :class="['chart-grid', { 'two-columns': isCompactRuleCharts }]"
      >
        <ChartPanel
          :empty="
            strategyRows.length === 0 &&
            Number(overview.totalOrderCount ?? 0) === 0
          "
          :empty-text="$t('data-insights.routing.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.routing.charts.ruleOrderShare')"
        >
          <EchartsUI ref="shareRef" height="280px" width="100%" />
        </ChartPanel>
        <ChartPanel
          :empty="strategyRowsWithData.length === 0"
          :empty-text="$t('data-insights.routing.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.routing.charts.attemptSuccessRateByRule')"
        >
          <EchartsUI ref="rateRef" height="280px" width="100%" />
        </ChartPanel>
      </section>

      <section class="chart-grid two-columns">
        <ChartPanel
          :empty="channelRows.length === 0"
          :empty-text="$t('data-insights.routing.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.routing.charts.channelTrafficDistribution')"
        >
          <EchartsUI ref="channelRef" height="280px" width="100%" />
        </ChartPanel>
        <ChartPanel
          :empty="trendRows.length === 0"
          :empty-text="$t('data-insights.routing.charts.noData')"
          height="280px"
          :pending="loading"
          :title="$t('data-insights.routing.charts.recoveredOrderTrend')"
        >
          <EchartsUI ref="recoveryRef" height="280px" width="100%" />
        </ChartPanel>
      </section>

      <section class="table-panel">
        <h2>{{ $t('data-insights.routing.table.title') }}</h2>
        <Table
          :columns="strategyColumns"
          :data-source="strategyTableRows"
          :loading="loading || strategyTableLoading"
          :pagination="strategyPagination"
          :row-key="getStrategyRowKey"
          size="middle"
          @change="handleStrategyTableChange"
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

.routing-filter-panel {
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

.routing-filter-panel :deep(.ant-select-selector),
.routing-filter-panel :deep(.ant-picker) {
  min-height: 32px;
  background: #f8fafc !important;
  border-color: #e4e7ec !important;
  border-radius: 6px;
}

.routing-filter-panel :deep(.ant-picker) {
  height: 32px;
  padding-top: 0;
  padding-bottom: 0;
}

.routing-filter-panel :deep(.ant-select-single .ant-select-selector) {
  align-items: center;
  height: 32px !important;
}

.routing-filter-panel :deep(.ant-select-single .ant-select-selection-item),
.routing-filter-panel
  :deep(.ant-select-single .ant-select-selection-placeholder) {
  display: flex;
  align-items: center;
  line-height: 30px !important;
}

.routing-filter-panel :deep(.ant-picker .ant-picker-input > input) {
  height: 30px;
  line-height: 30px;
}

.routing-filter-panel :deep(.ant-picker .ant-picker-range-separator),
.routing-filter-panel :deep(.ant-picker .ant-picker-suffix) {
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

.routing-filter-panel :deep(.ant-select:hover .ant-select-selector),
.routing-filter-panel :deep(.ant-picker:hover),
.routing-filter-panel :deep(.ant-select-focused .ant-select-selector),
.routing-filter-panel :deep(.ant-picker-focused) {
  border-color: #ff8a3d !important;
}

.routing-filter-panel :deep(.ant-select-focused .ant-select-selector),
.routing-filter-panel :deep(.ant-picker-focused) {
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
  .filter-actions {
    justify-content: flex-start;
  }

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

  .routing-filter-panel,
  .kpi-grid,
  .two-columns {
    grid-template-columns: 1fr;
  }

  .filter-item,
  .filter-item:first-child {
    width: 100%;
  }

  .date-item {
    width: 100%;
  }
}
</style>

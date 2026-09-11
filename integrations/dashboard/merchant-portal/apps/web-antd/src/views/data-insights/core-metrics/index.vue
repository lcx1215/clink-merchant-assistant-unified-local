<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { EchartsUIType } from '@vben/plugins/echarts';

import type {
  CoreMetricsChannelComparison,
  CoreMetricsCountryTrend,
  CoreMetricsFailureReason,
  CoreMetricsFunnelStep,
  CoreMetricsMetric,
  CoreMetricsTransaction,
  CoreMetricsTrend,
} from '#/api/data-insights/core-metrics';

import {
  computed,
  nextTick,
  onActivated,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
} from 'vue';

import { Page } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { QuestionCircleOutlined } from '@ant-design/icons-vue';
import { message, Switch, Tooltip } from 'ant-design-vue';
import dayjs from 'dayjs';

import {
  exportCoreMetricsTransactions,
  getCoreMetricsChannelComparison,
  getCoreMetricsChargebackRate,
  getCoreMetricsCheckoutConversionRate,
  getCoreMetricsCheckoutFunnel,
  getCoreMetricsCountrySuccessRateTrend,
  getCoreMetricsFailureReasons,
  getCoreMetricsFailureRecoveryRate,
  getCoreMetricsGmv,
  getCoreMetricsPaymentSuccessRate,
  getCoreMetricsRefundRate,
  getCoreMetricsTransactions,
  getCoreMetricsTrend,
} from '#/api/data-insights/core-metrics';
import { $t } from '#/locales';
import { useMerchantStore } from '#/store/merchant';
import { countryCodeOptions } from '#/utils/country';
import { getDictOptions } from '#/utils/dict';
import { downloadByData } from '#/utils/file/download';

import ChartPanel from './components/chart-panel.vue';
import FilterPanel from './components/filter-panel.vue';
import Funnel from './components/funnel.vue';
import MetricCard from './components/metric-card.vue';
import TransactionTable from './components/transaction-table.vue';

defineOptions({
  name: 'DataInsightsCoreMetrics',
});

type PaymentStatus =
  | 'canceled'
  | 'closed'
  | 'created'
  | 'disputed'
  | 'failed'
  | 'nextAction'
  | 'partialRefunded'
  | 'pending'
  | 'refundClosed'
  | 'refundCreated'
  | 'refunded'
  | 'refundFailed'
  | 'refunding'
  | 'succeeded'
  | 'unknown';
type SummaryMetricKey =
  | 'chargebackRate'
  | 'checkoutConversionRate'
  | 'failureRecoveryRate'
  | 'gmv'
  | 'paymentSuccessRate'
  | 'refundRate';

interface KpiItem {
  accent: string;
  helper: string;
  label: string;
  loading: boolean;
  tip?: string;
  value: string;
}

interface TransactionRecord {
  amount: number;
  cardLastFour: string;
  cardScheme: string;
  channel: string;
  channelTransactionId: string;
  country: string;
  customerEmail: string;
  customerId: string;
  currency: string;
  date: string;
  errorCode?: string;
  errorMessageZh?: string;
  executionDetailId?: string;
  flag3DS?: null | number;
  ipCountry: string;
  issuerRegion: string;
  merchantOrderId: string;
  orderId: string;
  paymentId: string;
  paymentMethod: string;
  paymentDetailStatus: PaymentStatus;
  paymentStatus: PaymentStatus;
  priceId: string;
  productId: string;
  retry?: boolean | null;
  routingStrategyName: string;
  rowKey: string;
  transactionMode: string;
}

interface FilterState {
  cardScheme: string;
  channel: string;
  country: string;
  currency: string;
  dedup: string;
  isRetry: 0 | 1 | '';
  paymentMethod: string;
}

const filters = reactive<FilterState>({
  paymentMethod: '',
  cardScheme: '',
  channel: '',
  country: '',
  currency: '',
  isRetry: '',
  dedup: 'CUSTOMER',
});

const isCustomerDedup = computed(() => filters.dedup === 'CUSTOMER');
const isOrderDedup = computed(() => filters.dedup === 'ORDER');
const shouldOmitChannel = computed(
  () => isCustomerDedup.value || isOrderDedup.value,
);

const CORE_METRICS_ERROR_MESSAGE_KEY = 'core-metrics-load-error';
let coreMetricsErrorTimer: number | undefined;

const dateRange = ref<[Dayjs, Dayjs]>([dayjs().subtract(6, 'day'), dayjs()]);

const methodOptions = getDictOptions(DictEnum.payment_method_type);
const cardSchemeOptions = getDictOptions(DictEnum.card_scheme_type);
const channelOptions = computed(() => [
  { label: 'clink', value: 'clink' },
  ...getDictOptions(DictEnum.channel_code_type),
]);
const countryOptions = countryCodeOptions();
const currencyOptions = getDictOptions(DictEnum.currency_type);

const isCardPayment = computed(
  () => filters.paymentMethod.toUpperCase() === 'CARD',
);

const metrics = reactive<Record<SummaryMetricKey, CoreMetricsMetric>>({
  chargebackRate: emptyMetric(),
  checkoutConversionRate: emptyMetric(),
  failureRecoveryRate: emptyMetric(),
  gmv: emptyMetric(),
  paymentSuccessRate: emptyMetric(),
  refundRate: emptyMetric(),
});
const merchantStore = useMerchantStore();
const trendRows = ref<CoreMetricsTrend[]>([]);
const channelRows = ref<CoreMetricsChannelComparison[]>([]);
const countryTrendRows = ref<CoreMetricsCountryTrend[]>([]);
const countryTrendShowCancel = ref(false);
const failureReasonRows = ref<CoreMetricsFailureReason[]>([]);
const checkoutFunnelRows = ref<CoreMetricsFunnelStep[]>([]);
const transactionRows = ref<TransactionRecord[]>([]);
const transactionTotal = ref(0);
const pageNum = ref(1);
const pageSize = ref(10);
const summaryLoading = reactive<Record<SummaryMetricKey, boolean>>({
  chargebackRate: false,
  checkoutConversionRate: false,
  failureRecoveryRate: false,
  gmv: false,
  paymentSuccessRate: false,
  refundRate: false,
});
const trendLoading = ref(false);
const channelLoading = ref(false);
const countryTrendLoading = ref(false);
const checkoutFunnelLoading = ref(false);
const failureReasonsLoading = ref(false);
const pageLoading = ref(false);
const exportLoading = ref(false);
let coreMetricsRequestSeq = 0;
let transactionRequestSeq = 0;
let hasMounted = false;

const trendRef = ref<EchartsUIType>();
const errorRef = ref<EchartsUIType>();
const channelRef = ref<EchartsUIType>();
const countryRef = ref<EchartsUIType>();

const {
  renderEcharts: renderTrend,
  resize: resizeTrend,
  getChartInstance: getTrendChart,
} = useEcharts(trendRef);
const { renderEcharts: renderError, resize: resizeError } =
  useEcharts(errorRef);
const {
  renderEcharts: renderChannel,
  resize: resizeChannel,
  getChartInstance: getChannelChart,
} = useEcharts(channelRef);
const {
  renderEcharts: renderCountryTrend,
  resize: resizeCountryTrend,
  getChartInstance: getCountryTrendChart,
} = useEcharts(countryRef);

const failureReasonBarColors = [
  '#ef4444',
  '#ff8a3d',
  '#f59e0b',
  '#3b82f6',
  '#a855f7',
  '#14b8a6',
  '#6366f1',
  '#22c55e',
];

function compactParams(params: Record<string, any>) {
  return Object.fromEntries(
    Object.entries(params).filter(
      ([, value]) => value !== '' && value !== undefined && value !== null,
    ),
  );
}

function buildQueryParams() {
  const [startDate, endDate] = dateRange.value;
  return compactParams({
    cardScheme: isCardPayment.value ? filters.cardScheme : '',
    channel: shouldOmitChannel.value ? '' : filters.channel,
    country: filters.country,
    currency: filters.currency,
    dedup: filters.dedup,
    endTime: endDate.add(1, 'day').startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    isRetry: isCustomerDedup.value ? '' : filters.isRetry,
    paymentMethod: filters.paymentMethod,
    startTime: startDate.startOf('day').format('YYYY-MM-DD HH:mm:ss'),
    timeGrain: 'HOUR',
  });
}

function buildNoDedupQueryParams() {
  const { dedup, ...params } = buildQueryParams();
  void dedup;
  return {
    ...params,
    dedup: 'NO_DEDUP',
  };
}

function buildOrderQueryParams() {
  return {
    ...buildQueryParams(),
    dedup: 'ORDER',
  };
}

function buildTransactionQueryParams() {
  const { dedup, ...params } = buildQueryParams();
  void dedup;
  return params;
}

function emptyMetric(): CoreMetricsMetric {
  return {
    cancelOrderCount: null,
    currency: null,
    denominator: null,
    numerator: null,
    paymentOrderCount: null,
    value: null,
    visible: false,
  };
}

function formatPercent(metric?: CoreMetricsMetric) {
  return `${Number(metric?.value ?? 0).toFixed(1)}%`;
}

function formatCount(value?: null | number) {
  return Number(value ?? 0).toLocaleString();
}

function escapeHtml(value?: null | string) {
  return String(value || '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function truncateText(value?: null | string, maxLength = 26) {
  const text = String(value || '-');
  return text.length > maxLength ? `${text.slice(0, maxLength)}...` : text;
}

function tooltipLine(label: string, value?: null | number | string) {
  return `<div class="core-metrics-tooltip-row"><span class="core-metrics-tooltip-label">${escapeHtml(
    label,
  )}:</span><span class="core-metrics-tooltip-value">${escapeHtml(
    String(value ?? '-'),
  )}</span></div>`;
}

function formatMoney(value?: null | number, currency?: null | string) {
  const amount = Number(value ?? 0);
  const prefix = currency || filters.currency || 'USD';
  return `${prefix} ${amount.toLocaleString(undefined, {
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })}`;
}

function mapOrderStatus(status?: null | number): PaymentStatus {
  switch (status) {
    case 0: {
      return 'created';
    }
    case 1: {
      return 'succeeded';
    }
    case 2: {
      return 'pending';
    }
    case 3: {
      return 'failed';
    }
    case 4: {
      return 'closed';
    }
    case 5: {
      return 'nextAction';
    }
    case 6: {
      return 'canceled';
    }
    case 7: {
      return 'partialRefunded';
    }
    case 8: {
      return 'refunded';
    }
    case 9: {
      return 'disputed';
    }
    default: {
      return 'unknown';
    }
  }
}

function mapPaymentDetailStatus(status?: null | number): PaymentStatus {
  switch (status) {
    case 0: {
      return 'created';
    }
    case 1: {
      return 'succeeded';
    }
    case 2: {
      return 'pending';
    }
    case 3: {
      return 'failed';
    }
    case 4: {
      return 'closed';
    }
    case 5: {
      return 'nextAction';
    }
    case 6: {
      return 'canceled';
    }
    case 7: {
      return 'refundCreated';
    }
    case 8: {
      return 'refunded';
    }
    case 9: {
      return 'refundFailed';
    }
    case 10: {
      return 'refundClosed';
    }
    case 12: {
      return 'refunding';
    }
    default: {
      return 'unknown';
    }
  }
}

function formatCountryCode(country?: null | string) {
  const countryCode = String(country || '')
    .trim()
    .toUpperCase();
  return countryCode || '-';
}

function formatBoolean(value?: boolean | null) {
  if (value === true) {
    return true;
  }
  if (value === false) {
    return false;
  }
  return null;
}

function mapTransaction(row: CoreMetricsTransaction): TransactionRecord {
  const paymentStatus = mapOrderStatus(row.paymentStatus);
  const failureReason =
    paymentStatus === 'succeeded' ? undefined : row.failureReason;
  return {
    amount: Number(row.amount ?? 0),
    cardLastFour: row.cardLastFour || '-',
    cardScheme: row.cardScheme || '-',
    channel: row.channel || '-',
    channelTransactionId: row.channelTransactionId || '-',
    country: formatCountryCode(row.country),
    customerEmail: row.customerEmail || '-',
    customerId: row.customerId || '-',
    currency: row.currency || '-',
    date: row.orderTime
      ? dayjs(row.orderTime).format('YYYY-MM-DD HH:mm:ss')
      : '-',
    errorCode: failureReason || undefined,
    errorMessageZh: failureReason || undefined,
    executionDetailId: row.executionDetailId || '-',
    flag3DS: row.flag3DS ?? null,
    ipCountry: formatCountryCode(row.ipCountry || row.country),
    issuerRegion: formatCountryCode(row.issuerRegion),
    merchantOrderId: row.merchantOrderId || '-',
    orderId: row.orderId,
    paymentId: row.paymentId || row.executionDetailId || '-',
    paymentDetailStatus: mapPaymentDetailStatus(row.paymentDetailStatus),
    paymentMethod: row.paymentMethod || '-',
    paymentStatus,
    priceId: row.priceId || '-',
    productId: row.productId || '-',
    retry: formatBoolean(row.retry),
    routingStrategyName: row.routingStrategyName || '-',
    rowKey: `${row.orderId}-${row.paymentId || row.executionDetailId || 'NO_PED'}`,
    transactionMode: row.transactionMode || '-',
  };
}

async function fetchTransactions() {
  const requestSeq = ++transactionRequestSeq;
  pageLoading.value = true;
  try {
    const data = await getCoreMetricsTransactions({
      ...buildTransactionQueryParams(),
      pageNum: pageNum.value,
      pageSize: pageSize.value,
    });
    if (!isCurrentTransactionRequest(requestSeq)) {
      return;
    }
    transactionRows.value = (data?.rows || []).map((row) =>
      mapTransaction(row),
    );
    transactionTotal.value = data?.total || 0;
  } catch (error) {
    if (isCurrentTransactionRequest(requestSeq)) {
      notifyCoreMetricsLoadError(error);
    }
  } finally {
    if (isCurrentTransactionRequest(requestSeq)) {
      pageLoading.value = false;
    }
  }
}

function isCurrentCoreMetricsRequest(seq: number) {
  return seq === coreMetricsRequestSeq;
}

function isCurrentTransactionRequest(seq: number) {
  return seq === transactionRequestSeq;
}

async function fetchMetric(
  key: SummaryMetricKey,
  query: Record<string, any>,
  fetcher: (params: Record<string, any>) => Promise<CoreMetricsMetric>,
  seq: number,
) {
  summaryLoading[key] = true;
  try {
    const data = await fetcher(query);
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    metrics[key] = data || emptyMetric();
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      summaryLoading[key] = false;
    }
  }
}

async function fetchTrend(params: Record<string, any>, seq: number) {
  trendLoading.value = true;
  try {
    const data = await getCoreMetricsTrend(params);
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    trendRows.value = data || [];
    await scheduleRenderChart(renderTrendChart, resizeTrend);
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      trendLoading.value = false;
    }
  }
}

async function fetchChannelComparison(
  _params: Record<string, any>,
  seq: number,
) {
  channelLoading.value = true;
  try {
    const data = await getCoreMetricsChannelComparison(
      buildNoDedupQueryParams(),
    );
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    channelRows.value = data || [];
    await scheduleRenderChart(renderChannelChart, resizeChannel);
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      channelLoading.value = false;
    }
  }
}

async function fetchCountryTrend(params: Record<string, any>, seq: number) {
  countryTrendLoading.value = true;
  try {
    const data = await getCoreMetricsCountrySuccessRateTrend(params);
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    countryTrendRows.value = data || [];
    await scheduleRenderChart(renderCountryTrendChart, resizeCountryTrend);
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      countryTrendLoading.value = false;
    }
  }
}

async function fetchFailureReasons(_params: Record<string, any>, seq: number) {
  failureReasonsLoading.value = true;
  try {
    const data = await getCoreMetricsFailureReasons(buildNoDedupQueryParams());
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    failureReasonRows.value = data || [];
    await scheduleRenderChart(renderFailureReasonChart, resizeError);
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      failureReasonsLoading.value = false;
    }
  }
}

async function fetchCheckoutFunnel(params: Record<string, any>, seq: number) {
  checkoutFunnelLoading.value = true;
  try {
    const data = await getCoreMetricsCheckoutFunnel(params);
    if (!isCurrentCoreMetricsRequest(seq)) {
      return;
    }
    checkoutFunnelRows.value = data || [];
  } finally {
    if (isCurrentCoreMetricsRequest(seq)) {
      checkoutFunnelLoading.value = false;
    }
  }
}

function notifyCoreMetricsLoadError(error: unknown) {
  console.error(error);
  if (coreMetricsErrorTimer) {
    return;
  }
  coreMetricsErrorTimer = window.setTimeout(() => {
    message.destroy();
    message.error({
      content: resolveCoreMetricsErrorMessage(error),
      key: CORE_METRICS_ERROR_MESSAGE_KEY,
    });
    coreMetricsErrorTimer = undefined;
  });
}

function resolveCoreMetricsErrorMessage(error: unknown) {
  if (isCoreMetricsPermissionError(error)) {
    return $t('ui.fallback.http.forbidden');
  }
  return $t('http.apiRequestFailed');
}

function isCoreMetricsPermissionError(error: unknown) {
  if (!error || typeof error !== 'object') {
    return false;
  }
  const errorRecord = error as Record<string, any>;
  const code = errorRecord.code ?? errorRecord.response?.status;
  if (code === 403 || code === '403') {
    return true;
  }

  const messageText = String(
    errorRecord.msg ??
      errorRecord.message ??
      errorRecord.response?.data?.msg ??
      errorRecord.response?.data?.message ??
      '',
  ).toLowerCase();

  return (
    messageText.includes('forbidden') ||
    messageText.includes('没有访问权限') ||
    messageText.includes('无权限')
  );
}

async function runCoreMetricsTask(task: Promise<void>) {
  try {
    await task;
  } catch (error) {
    notifyCoreMetricsLoadError(error);
  }
}

function fetchCoreMetrics(resetPage = true) {
  if (resetPage) {
    pageNum.value = 1;
  }
  const params = buildQueryParams();
  const orderParams = buildOrderQueryParams();
  const countryTrendParams = buildNoDedupQueryParams();
  const requestSeq = ++coreMetricsRequestSeq;

  void runCoreMetricsTask(
    fetchMetric(
      'paymentSuccessRate',
      params,
      getCoreMetricsPaymentSuccessRate,
      requestSeq,
    ),
  );
  void runCoreMetricsTask(
    fetchMetric(
      'chargebackRate',
      params,
      getCoreMetricsChargebackRate,
      requestSeq,
    ),
  );
  void runCoreMetricsTask(
    fetchMetric('refundRate', params, getCoreMetricsRefundRate, requestSeq),
  );
  void runCoreMetricsTask(
    fetchMetric(
      'checkoutConversionRate',
      params,
      getCoreMetricsCheckoutConversionRate,
      requestSeq,
    ),
  );
  metrics.failureRecoveryRate = emptyMetric();
  void runCoreMetricsTask(
    fetchMetric(
      'failureRecoveryRate',
      orderParams,
      getCoreMetricsFailureRecoveryRate,
      requestSeq,
    ),
  );
  void runCoreMetricsTask(
    fetchMetric('gmv', orderParams, getCoreMetricsGmv, requestSeq),
  );
  void runCoreMetricsTask(fetchTrend(params, requestSeq));
  void runCoreMetricsTask(fetchChannelComparison(params, requestSeq));
  void runCoreMetricsTask(fetchCountryTrend(countryTrendParams, requestSeq));
  void runCoreMetricsTask(fetchFailureReasons(params, requestSeq));
  void runCoreMetricsTask(fetchCheckoutFunnel(params, requestSeq));
  void fetchTransactions();
}

async function scheduleRenderChart(
  renderChart: () => Promise<void> | void,
  resizeChart: () => void,
) {
  await nextTick();
  window.requestAnimationFrame(async () => {
    await renderChart();
    window.setTimeout(() => {
      resizeChart();
    }, 80);
  });
}

function resetFilters() {
  filters.paymentMethod = '';
  filters.cardScheme = '';
  filters.channel = '';
  filters.country = '';
  filters.currency = '';
  filters.isRetry = '';
  filters.dedup = 'CUSTOMER';
  dateRange.value = [dayjs().subtract(6, 'day'), dayjs()];
  void fetchCoreMetrics();
}

function handleSearch() {
  void fetchCoreMetrics();
}

function handleTablePageChange(nextPageNum: number, nextPageSize: number) {
  pageNum.value = nextPageNum;
  pageSize.value = nextPageSize;
  void fetchTransactions();
}

async function handleExportTransactions() {
  exportLoading.value = true;
  try {
    const data = await exportCoreMetricsTransactions(
      buildTransactionQueryParams(),
    );
    const timestamp = dayjs().format('YYYYMMDDHHmmss');
    downloadByData(
      data,
      `core-metrics-transactions-${timestamp}.csv`,
      'text/csv;charset=utf-8',
    );
  } finally {
    exportLoading.value = false;
  }
}

const kpis = computed<KpiItem[]>(() => {
  const items: KpiItem[] = [
    {
      accent: '#16a34a',
      label: $t('data-insights.coreMetrics.metrics.successRate'),
      loading: summaryLoading.paymentSuccessRate,
      value: formatPercent(metrics.paymentSuccessRate),
      helper: $t('data-insights.coreMetrics.metrics.successAttempt', {
        attempts: formatCount(
          Number(metrics.paymentSuccessRate.denominator ?? 0) +
            Number(metrics.paymentSuccessRate.cancelOrderCount ?? 0),
        ),
        success: formatCount(metrics.paymentSuccessRate.numerator),
        cancel: formatCount(metrics.paymentSuccessRate.cancelOrderCount),
      }),
    },
    {
      accent: '#f04438',
      label: $t('data-insights.coreMetrics.metrics.chargebackRate'),
      loading: summaryLoading.chargebackRate,
      value: formatPercent(metrics.chargebackRate),
      helper: $t('data-insights.coreMetrics.metrics.chargebackSuccess', {
        chargeback: formatCount(metrics.chargebackRate.numerator),
        success: formatCount(metrics.chargebackRate.denominator),
      }),
    },
    {
      accent: '#ff8a3d',
      label: $t('data-insights.coreMetrics.metrics.refundRate'),
      loading: summaryLoading.refundRate,
      value: formatPercent(metrics.refundRate),
      helper: $t('data-insights.coreMetrics.metrics.refundSuccess', {
        refund: formatCount(metrics.refundRate.numerator),
        success: formatCount(metrics.refundRate.denominator),
      }),
    },
    {
      accent: '#2e90fa',
      label: $t('data-insights.coreMetrics.metrics.checkoutConversionRate'),
      loading: summaryLoading.checkoutConversionRate,
      value: formatPercent(metrics.checkoutConversionRate),
      helper: $t('data-insights.coreMetrics.metrics.successSession', {
        successSessions: formatCount(metrics.checkoutConversionRate.numerator),
        totalSessions: formatCount(metrics.checkoutConversionRate.denominator),
      }),
    },
    {
      accent: '#7a5af8',
      label: $t('data-insights.coreMetrics.metrics.gmv'),
      loading: summaryLoading.gmv,
      tip: $t('data-insights.coreMetrics.tips.orderDimension'),
      value: formatMoney(metrics.gmv.value, metrics.gmv.currency),
      helper: $t('data-insights.coreMetrics.metrics.successfulOrdersOnly'),
    },
  ];
  if (metrics.failureRecoveryRate.visible) {
    items.splice(4, 0, {
      accent: '#12b76a',
      label: $t('data-insights.coreMetrics.metrics.failureRecoveryRate'),
      loading: summaryLoading.failureRecoveryRate,
      tip: $t('data-insights.coreMetrics.tips.orderDimension'),
      value: formatPercent(metrics.failureRecoveryRate),
      helper: $t('data-insights.coreMetrics.metrics.retryRecovery', {
        retryRequests: formatCount(metrics.failureRecoveryRate.denominator),
        retrySuccess: formatCount(metrics.failureRecoveryRate.numerator),
      }),
    });
  }
  return items;
});

const kpiGridStyle = computed(() => ({
  '--kpi-columns': String(Math.max(kpis.value.length, 1)),
}));

const funnelSteps = computed(() => {
  return checkoutFunnelRows.value.map((item) => ({
    label:
      $t(`data-insights.coreMetrics.funnel.${item.step}`) ||
      item.label ||
      item.step,
    overallRate: Number(item.overallRate || 0),
    stepRate: Number(item.stepRate || 0),
    value: Number(item.value || 0),
  }));
});

const isTrendEmpty = computed(() =>
  trendRows.value.every(
    (item) =>
      Number(item.paymentOrderCount || 0) === 0 &&
      Number(item.successOrderCount || 0) === 0,
  ),
);
const isFailureReasonsEmpty = computed(() =>
  failureReasonRows.value.every((item) => Number(item.failureCount || 0) === 0),
);
const isChannelComparisonEmpty = computed(() =>
  channelRows.value.every(
    (item) =>
      Number(item.paymentOrderCount || 0) === 0 &&
      Number(item.successOrderCount || 0) === 0,
  ),
);
const isCountryTrendEmpty = computed(() =>
  countryTrendRows.value.every(
    (item) =>
      Number(item.paymentOrderCount || 0) === 0 &&
      Number(item.successOrderCount || 0) === 0,
  ),
);

function emptyChartOption(): Parameters<typeof renderTrend>[0] {
  return {
    grid: { bottom: 0, left: 0, right: 0, top: 0 },
    series: [],
    xAxis: { show: false, type: 'category' as const },
    yAxis: { show: false, type: 'value' as const },
  };
}

function chartBaseStyle() {
  return {
    axisLabelStyle: { color: '#667085', fontSize: 12 },
    axisNameStyle: { color: '#667085', fontSize: 12, fontWeight: 600 },
    orderBarColor: '#6bb8ff',
    successLineColor: '#ff7a45',
  };
}

function countLabel() {
  return isCustomerDedup.value
    ? $t('data-insights.coreMetrics.charts.userCount')
    : $t('data-insights.coreMetrics.charts.orderCount');
}

function successCountLabel() {
  return isCustomerDedup.value
    ? $t('data-insights.coreMetrics.charts.successUserCount')
    : $t('data-insights.coreMetrics.charts.successOrderCount');
}

function mergeLegendSelected(
  chartGetter: () => any,
  defaultSelected: Record<string, boolean>,
  selectedOverride?: Record<string, boolean>,
) {
  const currentSelected =
    (chartGetter()?.getOption()?.legend?.[0]?.selected as
      | Record<string, boolean>
      | undefined) || {};
  return {
    ...defaultSelected,
    ...currentSelected,
    ...(selectedOverride && selectedOverride),
  };
}

function calcSuccessRate(successCount: number, denominator: number) {
  if (denominator <= 0) {
    return 100;
  }
  return Number(((successCount * 100) / denominator).toFixed(1));
}

function calcCountrySuccessRate(
  successCount: number,
  paymentOrderCount: number,
  cancelOrderCount: number,
) {
  if (paymentOrderCount <= 0) {
    return null;
  }
  const denominator = countryTrendShowCancel.value
    ? paymentOrderCount
    : Math.max(0, paymentOrderCount - cancelOrderCount);
  if (denominator <= 0) {
    return 0;
  }
  return Number(((successCount * 100) / denominator).toFixed(1));
}

function isSeriesVisible(
  selectedMap: Record<string, boolean> | undefined,
  seriesName: string,
  fallback = false,
) {
  const selected = selectedMap?.[seriesName];
  return selected === undefined ? fallback : selected !== false;
}

function renderTrendChart(selectedOverride?: Record<string, boolean>) {
  const { axisLabelStyle, axisNameStyle, orderBarColor, successLineColor } =
    chartBaseStyle();
  const dates = trendRows.value.map((item) => item.date);
  const trendCancelCounts = trendRows.value.map((item) =>
    Number(item.cancelOrderCount || 0),
  );
  const trendSuccessCounts = trendRows.value.map((item) =>
    Number(item.successOrderCount || 0),
  );
  const cancelSeriesName = $t(
    'data-insights.coreMetrics.charts.cancelOrderCount',
  );
  const trendAllCounts = trendRows.value.map((item) =>
    Number(item.paymentOrderCount || 0),
  );
  const trendBaseCounts = trendRows.value.map((item) => {
    const total = Number(item.paymentOrderCount || 0);
    const cancel = Number(item.cancelOrderCount || 0);
    return Math.max(0, total - cancel);
  });
  const legendSelected = mergeLegendSelected(
    getTrendChart,
    { [cancelSeriesName]: false },
    selectedOverride,
  );
  const cancelVisible = isSeriesVisible(legendSelected, cancelSeriesName);
  const trendSuccessRates = trendRows.value.map((_, index) => {
    const denominator = cancelVisible
      ? (trendAllCounts[index] ?? 0)
      : (trendBaseCounts[index] ?? 0);
    return calcSuccessRate(trendSuccessCounts[index] ?? 0, denominator);
  });
  renderTrend(
    isTrendEmpty.value
      ? emptyChartOption()
      : {
          color: [orderBarColor, '#8bd8be', successLineColor],
          grid: { bottom: 36, left: 44, right: 44, top: 30 },
          legend: {
            selected: legendSelected,
            top: 0,
          },
          tooltip: {
            trigger: 'axis',
            className: 'core-metrics-tooltip',
            formatter: (params: any) => {
              const items = Array.isArray(params) ? params : [params];
              const date = String(items[0]?.axisValue ?? '-');
              const dataIndex = Number(items[0]?.dataIndex ?? 0);
              const currentLegendSelected = mergeLegendSelected(getTrendChart, {
                [cancelSeriesName]: false,
              });
              const currentCancelVisible = isSeriesVisible(
                currentLegendSelected,
                cancelSeriesName,
              );
              const denominator = currentCancelVisible
                ? (trendAllCounts[dataIndex] ?? 0)
                : (trendBaseCounts[dataIndex] ?? 0);
              return [
                `<div class="core-metrics-tooltip-title">${escapeHtml(date)}</div>`,
                tooltipLine(
                  countLabel(),
                  currentCancelVisible
                    ? (trendAllCounts[dataIndex] ?? '-')
                    : (trendBaseCounts[dataIndex] ?? '-'),
                ),
                ...(currentCancelVisible
                  ? [
                      tooltipLine(
                        $t('data-insights.coreMetrics.charts.cancelOrderCount'),
                        trendCancelCounts[dataIndex] ?? '-',
                      ),
                    ]
                  : []),
                tooltipLine(
                  successCountLabel(),
                  trendSuccessCounts[dataIndex] ?? '-',
                ),
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.successRate'),
                  denominator === 0
                    ? '-'
                    : `${Number(
                        (
                          ((trendSuccessCounts[dataIndex] || 0) * 100) /
                          denominator
                        ).toFixed(1),
                      )}%`,
                ),
              ].join('');
            },
          },
          xAxis: {
            axisLabel: axisLabelStyle,
            axisLine: { lineStyle: { color: '#e4e7ec' } },
            axisTick: { show: false },
            data: dates,
            type: 'category',
          },
          yAxis: [
            {
              name: countLabel(),
              nameTextStyle: axisNameStyle,
              axisLabel: axisLabelStyle,
              splitLine: { lineStyle: { color: '#f1f4f8' } },
              type: 'value',
            },
            {
              max: 100,
              min: 0,
              name: $t('data-insights.coreMetrics.charts.successRate'),
              nameTextStyle: axisNameStyle,
              axisLabel: {
                ...axisLabelStyle,
                formatter: '{value}%',
              },
              splitLine: { show: false },
              type: 'value',
            },
          ],
          series: [
            {
              data: trendBaseCounts,
              itemStyle: {
                borderRadius: 0,
                color: orderBarColor,
              },
              name: countLabel(),
              stack: 'totalWithCancel',
              type: 'bar',
              yAxisIndex: 0,
            },
            {
              data: trendSuccessCounts,
              itemStyle: { borderRadius: 0, color: '#8bd8be' },
              name: successCountLabel(),
              barGap: '-100%',
              type: 'bar',
              yAxisIndex: 0,
              z: 4,
            },
            {
              data: trendCancelCounts,
              itemStyle: { borderRadius: 0, color: '#98a2b3' },
              name: cancelSeriesName,
              stack: 'totalWithCancel',
              type: 'bar',
              yAxisIndex: 0,
              z: 2,
            },
            {
              connectNulls: true,
              data: trendSuccessRates,
              id: 'trend-success-rate-line',
              itemStyle: { color: successLineColor },
              lineStyle: { color: successLineColor, width: 3 },
              name: $t('data-insights.coreMetrics.charts.successRate'),
              showSymbol: true,
              smooth: false,
              symbol: 'circle',
              symbolSize: 8,
              type: 'line',
              yAxisIndex: 1,
              z: 5,
            },
          ],
        },
  );
  const trendChart = getTrendChart();
  if (trendChart) {
    trendChart.off('legendselectchanged');
    trendChart.on('legendselectchanged', (params: any) => {
      const selected = params?.selected as Record<string, boolean> | undefined;
      const cancelEnabled = isSeriesVisible(selected, cancelSeriesName);
      const trendSuccessRateData = trendRows.value.map((_, index) => {
        const denominator = cancelEnabled
          ? (trendAllCounts[index] ?? 0)
          : (trendBaseCounts[index] ?? 0);
        return calcSuccessRate(trendSuccessCounts[index] ?? 0, denominator);
      });
      trendChart.setOption({
        series: [
          {
            data: trendSuccessRateData,
            id: 'trend-success-rate-line',
          },
        ],
      });
    });
  }
}

function renderFailureReasonChart() {
  const { axisLabelStyle } = chartBaseStyle();
  const errorEntries =
    failureReasonRows.value.length > 0
      ? failureReasonRows.value.map((item) => ({
          code: item.code || 'UNKNOWN',
          count: Number(item.failureCount || 0),
        }))
      : [
          {
            code: $t('data-insights.coreMetrics.charts.noFailures'),
            count: 0,
          },
        ];
  const errorChartEntries = [...errorEntries].reverse();

  renderError(
    isFailureReasonsEmpty.value
      ? emptyChartOption()
      : {
          color: ['#ff8a3d'],
          grid: { bottom: 30, left: 132, right: 24, top: 12 },
          tooltip: {
            appendToBody: true,
            className: 'core-metrics-tooltip',
            confine: true,
            extraCssText: 'z-index: 3000; pointer-events: none;',
            formatter: (params: any) => {
              const item = Array.isArray(params) ? params[0] : params;
              const data = item?.data || {};
              return [
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.statusCode'),
                  data.code,
                ),
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.failureCount'),
                  data.value,
                ),
              ].join('');
            },
            position: (
              point: [number, number],
              _params: any,
              _dom: any,
              _rect: any,
              size: any,
            ) => {
              const offset = 16;
              const [pointLeft = 0, pointTop = 0] = point;
              const minLeft = window.innerWidth > 760 ? 96 : 12;
              const maxLeft = Math.max(
                minLeft,
                size.viewSize[0] - size.contentSize[0] - offset,
              );
              const maxTop = Math.max(
                offset,
                size.viewSize[1] - size.contentSize[1] - offset,
              );
              const left = Math.min(
                Math.max(pointLeft + offset, minLeft),
                maxLeft,
              );
              const top = Math.min(
                Math.max(pointTop - size.contentSize[1] / 2, offset),
                maxTop,
              );
              return [left, top];
            },
            trigger: 'item',
          },
          xAxis: {
            axisLabel: axisLabelStyle,
            splitLine: { lineStyle: { color: '#f1f4f8' } },
            type: 'value',
          },
          yAxis: {
            axisLabel: {
              ...axisLabelStyle,
              formatter: (value: string) => truncateText(value, 18),
              margin: 8,
              overflow: 'truncate',
              width: 112,
            },
            axisLine: { lineStyle: { color: '#e4e7ec' } },
            axisTick: { show: false },
            data: errorChartEntries.map((item) => item.code),
            type: 'category',
          },
          series: [
            {
              barMaxWidth: 28,
              data: errorChartEntries.map((item, index) => ({
                code: item.code,
                itemStyle: {
                  color:
                    failureReasonBarColors[
                      (errorChartEntries.length - 1 - index) %
                        failureReasonBarColors.length
                    ],
                },
                value: item.count,
              })),
              itemStyle: { borderRadius: 0 },
              name: $t('data-insights.coreMetrics.charts.failureCount'),
              type: 'bar',
            },
          ],
        },
  );
}

function renderChannelChart(selectedOverride?: Record<string, boolean>) {
  const { axisLabelStyle, axisNameStyle, orderBarColor, successLineColor } =
    chartBaseStyle();
  const successBarColor = '#8bd8be';
  const cancelBarColor = '#98a2b3';
  const channelKeys = channelRows.value.map(
    (item) => item.channel || 'UNKNOWN',
  );
  const channelCancelCounts = channelRows.value.map((item) =>
    Number(item.cancelOrderCount || 0),
  );
  const channelSuccessCounts = channelRows.value.map((item) =>
    Number(item.successOrderCount || 0),
  );
  const cancelSeriesName = $t(
    'data-insights.coreMetrics.charts.cancelOrderCount',
  );
  const channelAllCounts = channelRows.value.map((item) =>
    Number(item.paymentOrderCount || 0),
  );
  const channelBaseCounts = channelRows.value.map((item) => {
    const total = Number(item.paymentOrderCount || 0);
    const cancel = Number(item.cancelOrderCount || 0);
    return Math.max(0, total - cancel);
  });
  const legendSelected = mergeLegendSelected(
    getChannelChart,
    { [cancelSeriesName]: false },
    selectedOverride,
  );
  const cancelVisible = isSeriesVisible(legendSelected, cancelSeriesName);
  const channelSuccessRates = channelRows.value.map((_, index) => {
    const denominator = cancelVisible
      ? (channelAllCounts[index] ?? 0)
      : (channelBaseCounts[index] ?? 0);
    return calcSuccessRate(channelSuccessCounts[index] ?? 0, denominator);
  });

  renderChannel(
    isChannelComparisonEmpty.value
      ? emptyChartOption()
      : {
          color: [orderBarColor, cancelBarColor, successBarColor],
          grid: { bottom: 36, left: 44, right: 44, top: 36 },
          legend: {
            selected: legendSelected,
            top: 0,
          },
          tooltip: {
            trigger: 'axis',
            className: 'core-metrics-tooltip',
            formatter: (params: any) => {
              const items = Array.isArray(params) ? params : [params];
              const channel = String(items[0]?.axisValue ?? '-');
              const dataIndex = Number(items[0]?.dataIndex ?? 0);
              const currentLegendSelected = mergeLegendSelected(
                getChannelChart,
                { [cancelSeriesName]: false },
              );
              const currentCancelVisible = isSeriesVisible(
                currentLegendSelected,
                cancelSeriesName,
              );
              const denominator = currentCancelVisible
                ? (channelAllCounts[dataIndex] ?? 0)
                : (channelBaseCounts[dataIndex] ?? 0);
              return [
                `<div class="core-metrics-tooltip-title">${escapeHtml(channel)}</div>`,
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.orderCount'),
                  currentCancelVisible
                    ? (channelAllCounts[dataIndex] ?? '-')
                    : (channelBaseCounts[dataIndex] ?? '-'),
                ),
                ...(currentCancelVisible
                  ? [
                      tooltipLine(
                        cancelSeriesName,
                        channelCancelCounts[dataIndex] ?? '-',
                      ),
                    ]
                  : []),
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.successOrderCount'),
                  channelSuccessCounts[dataIndex] ?? '-',
                ),
                tooltipLine(
                  $t('data-insights.coreMetrics.charts.successRate'),
                  denominator === 0
                    ? '-'
                    : `${Number(
                        (
                          ((channelSuccessCounts[dataIndex] || 0) * 100) /
                          denominator
                        ).toFixed(1),
                      )}%`,
                ),
              ].join('');
            },
          },
          xAxis: {
            axisLabel: axisLabelStyle,
            axisLine: { lineStyle: { color: '#e4e7ec' } },
            axisTick: { show: false },
            data: channelKeys,
            type: 'category',
          },
          yAxis: [
            {
              name: $t('data-insights.coreMetrics.charts.orderCount'),
              nameTextStyle: axisNameStyle,
              axisLabel: axisLabelStyle,
              splitLine: { lineStyle: { color: '#f1f4f8' } },
              type: 'value',
            },
            {
              max: 100,
              min: 0,
              name: $t('data-insights.coreMetrics.charts.successRate'),
              nameTextStyle: axisNameStyle,
              axisLabel: {
                ...axisLabelStyle,
                formatter: '{value}%',
              },
              splitLine: { show: false },
              type: 'value',
            },
          ],
          series: [
            {
              data: channelBaseCounts,
              itemStyle: { borderRadius: 0, color: orderBarColor },
              name: $t('data-insights.coreMetrics.charts.orderCount'),
              stack: 'channelTotalWithCancel',
              type: 'bar',
            },
            {
              data: channelCancelCounts,
              itemStyle: { borderRadius: 0, color: cancelBarColor },
              name: cancelSeriesName,
              stack: 'channelTotalWithCancel',
              type: 'bar',
              z: 2,
            },
            {
              barGap: '-100%',
              data: channelSuccessCounts,
              itemStyle: { borderRadius: 0, color: successBarColor },
              name: $t('data-insights.coreMetrics.charts.successOrderCount'),
              type: 'bar',
              z: 4,
            },
            {
              data: channelSuccessRates,
              id: 'channel-success-rate-line',
              itemStyle: { color: successLineColor },
              lineStyle: { color: successLineColor, width: 3 },
              name: $t('data-insights.coreMetrics.charts.successRate'),
              showSymbol: true,
              smooth: false,
              symbol: 'circle',
              symbolSize: 8,
              type: 'line',
              yAxisIndex: 1,
              z: 5,
            },
          ],
        },
  );
  const channelChart = getChannelChart();
  if (channelChart) {
    channelChart.off('legendselectchanged');
    channelChart.on('legendselectchanged', (params: any) => {
      const selected = params?.selected as Record<string, boolean> | undefined;
      const cancelEnabled = isSeriesVisible(selected, cancelSeriesName);
      const channelSuccessRateData = channelRows.value.map((_, index) => {
        const denominator = cancelEnabled
          ? (channelAllCounts[index] ?? 0)
          : (channelBaseCounts[index] ?? 0);
        return calcSuccessRate(channelSuccessCounts[index] ?? 0, denominator);
      });
      channelChart.setOption({
        series: [
          {
            data: channelSuccessRateData,
            id: 'channel-success-rate-line',
          },
        ],
      });
    });
  }
}

function renderCountryTrendChart() {
  const { axisLabelStyle, axisNameStyle } = chartBaseStyle();
  const { countries, dates, legendSelected, series } =
    buildCountryTrendChartData();
  const countryColors = [
    '#175cd3',
    '#16a34a',
    '#f97316',
    '#7c3aed',
    '#0891b2',
    '#db2777',
  ];

  renderCountryTrend(
    isCountryTrendEmpty.value
      ? emptyChartOption()
      : {
          color: countryColors,
          grid: { bottom: 36, left: 48, right: 24, top: 42 },
          legend: {
            selected: legendSelected,
            data: countries,
            top: 0,
            type: 'scroll',
          },
          tooltip: {
            trigger: 'axis',
            className: 'core-metrics-tooltip',
            formatter: (params: any) => {
              const items = Array.isArray(params) ? params : [params];
              const date = String(items[0]?.axisValue ?? '-');
              const lineItems = items.filter(
                (item: any) => item?.seriesType === 'line',
              );
              return [
                `<div class="core-metrics-tooltip-title">${escapeHtml(date)}</div>`,
                ...lineItems.map((item: any) => {
                  const data = item?.data || {};
                  const rateText =
                    data.value === null || data.value === undefined
                      ? '-'
                      : `${data.value}%`;
                  return tooltipLine(
                    data.country || item?.seriesName || '-',
                    `${rateText} ${formatCount(data.successOrderCount)}/${formatCount(
                      data.denominator,
                    )}`,
                  );
                }),
              ].join('');
            },
          },
          xAxis: {
            axisLabel: axisLabelStyle,
            axisLine: { lineStyle: { color: '#e4e7ec' } },
            axisTick: { show: false },
            data: dates,
            type: 'category',
          },
          yAxis: {
            max: 100,
            min: 0,
            name: $t('data-insights.coreMetrics.charts.successRate'),
            nameTextStyle: axisNameStyle,
            axisLabel: {
              ...axisLabelStyle,
              formatter: '{value}%',
            },
            splitLine: { lineStyle: { color: '#f1f4f8' } },
            type: 'value',
          },
          series,
        },
  );
}

function buildCountryTrendChartData() {
  const countryOrderCounts = new Map<string, number>();
  countryTrendRows.value.forEach((item) => {
    const country = item.country || 'UNKNOWN';
    countryOrderCounts.set(
      country,
      (countryOrderCounts.get(country) || 0) +
        Number(item.paymentOrderCount || 0),
    );
  });
  const countries = [...countryOrderCounts.entries()]
    .sort(
      (left, right) => right[1] - left[1] || left[0].localeCompare(right[0]),
    )
    .map(([country]) => country);
  const dates = [
    ...new Set(countryTrendRows.value.map((item) => item.date || '-')),
  ].sort();
  const rowsByCountryDate = new Map<string, CoreMetricsCountryTrend>();
  countryTrendRows.value.forEach((item) => {
    rowsByCountryDate.set(
      `${item.country || 'UNKNOWN'}__${item.date || '-'}`,
      item,
    );
  });
  const countryColors = [
    '#175cd3',
    '#16a34a',
    '#f97316',
    '#7c3aed',
    '#0891b2',
    '#db2777',
  ];
  const legendSelected: Record<string, boolean> = {};
  countries.forEach((country) => {
    legendSelected[country] = country !== 'UNKNOWN';
  });

  const series = countries.map((country, index) => ({
    id: `country-trend-${country}`,
    connectNulls: true,
    data: dates.map((date) => {
      const row = rowsByCountryDate.get(`${country}__${date}`);
      const paymentOrderCount = Number(row?.paymentOrderCount || 0);
      const cancelOrderCount = Number(row?.cancelOrderCount || 0);
      const successOrderCount = Number(row?.successOrderCount || 0);
      const denominator = countryTrendShowCancel.value
        ? paymentOrderCount
        : Math.max(0, paymentOrderCount - cancelOrderCount);
      return {
        cancelOrderCount,
        country,
        denominator,
        paymentOrderCount,
        successOrderCount,
        value: calcCountrySuccessRate(
          successOrderCount,
          paymentOrderCount,
          cancelOrderCount,
        ),
      };
    }),
    itemStyle: { color: countryColors[index % countryColors.length] },
    lineStyle: {
      color: countryColors[index % countryColors.length],
      width: 2.5,
    },
    name: country,
    showSymbol: true,
    smooth: 0.18,
    symbol: 'circle',
    symbolSize: 6,
    type: 'line' as const,
    z: 3,
  }));

  return {
    countries,
    dates,
    legendSelected,
    series,
  };
}

async function updateCountryTrendSeries() {
  if (isCountryTrendEmpty.value) {
    renderCountryTrendChart();
    return;
  }
  const countryTrendChart = getCountryTrendChart();
  if (!countryTrendChart) {
    renderCountryTrendChart();
    return;
  }
  const { series } = buildCountryTrendChartData();
  countryTrendChart.setOption({ series });
}

onMounted(() => {
  void fetchCoreMetrics();
  hasMounted = true;
});

onActivated(() => {
  if (!hasMounted) {
    return;
  }
  void fetchCoreMetrics(false);
});

onBeforeUnmount(() => {
  if (coreMetricsErrorTimer) {
    window.clearTimeout(coreMetricsErrorTimer);
  }
});

watch(
  () => filters.paymentMethod,
  () => {
    if (!isCardPayment.value) {
      filters.cardScheme = '';
    }
  },
);

watch(
  () => filters.dedup,
  () => {
    if (shouldOmitChannel.value) {
      filters.channel = '';
    }
    if (isCustomerDedup.value) {
      filters.isRetry = '';
    }
  },
);

watch(countryTrendShowCancel, () => {
  void scheduleRenderChart(updateCountryTrendSeries, resizeCountryTrend);
});

watch(
  () => merchantStore.currentMechantId,
  (merchantId, previousMerchantId) => {
    if (!hasMounted || !merchantId || merchantId === previousMerchantId) {
      return;
    }
    void fetchCoreMetrics();
  },
);
</script>

<template>
  <Page content-class="data-insights-page">
    <div class="data-insights-shell">
      <section class="page-heading">
        <div>
          <h1>{{ $t('data-insights.coreMetrics.title') }}</h1>
        </div>
      </section>

      <FilterPanel
        v-model:date-range="dateRange"
        v-model:filters="filters"
        :card-scheme-options="cardSchemeOptions"
        :channel-options="channelOptions"
        :country-options="countryOptions"
        :currency-options="currencyOptions"
        :method-options="methodOptions"
        @reset="resetFilters"
        @search="handleSearch"
      />

      <section
        class="kpi-grid"
        :aria-label="$t('data-insights.coreMetrics.title')"
        :style="kpiGridStyle"
      >
        <MetricCard
          v-for="item in kpis"
          :key="item.label"
          :accent="item.accent"
          :helper="item.helper"
          :label="item.label"
          :loading="item.loading"
          :value="item.value"
        >
          <template v-if="item.tip" #label-extra>
            <Tooltip :title="item.tip">
              <QuestionCircleOutlined class="metric-tip-icon" />
            </Tooltip>
          </template>
        </MetricCard>
      </section>

      <section class="chart-grid two-columns">
        <ChartPanel
          :empty="isTrendEmpty"
          :empty-text="$t('data-insights.coreMetrics.charts.noData')"
          height="280px"
          :pending="trendLoading"
          :title="$t('data-insights.coreMetrics.charts.coreMetricTrend')"
        >
          <EchartsUI ref="trendRef" height="280px" width="100%" />
        </ChartPanel>
        <ChartPanel
          :title="$t('data-insights.coreMetrics.charts.checkoutFunnel')"
          height="280px"
          :pending="checkoutFunnelLoading"
        >
          <Funnel :steps="funnelSteps" />
        </ChartPanel>
      </section>

      <section class="chart-grid two-columns">
        <ChartPanel
          :empty="isFailureReasonsEmpty"
          :empty-text="$t('data-insights.coreMetrics.charts.noData')"
          :title="$t('data-insights.coreMetrics.charts.topFailureReasons')"
          height="280px"
          :pending="failureReasonsLoading"
        >
          <EchartsUI ref="errorRef" height="280px" width="100%" />
        </ChartPanel>
        <ChartPanel
          :empty="isChannelComparisonEmpty"
          :empty-text="$t('data-insights.coreMetrics.charts.noData')"
          :title="
            $t('data-insights.coreMetrics.charts.channelSuccessRateComparison')
          "
          height="280px"
          :pending="channelLoading"
        >
          <EchartsUI ref="channelRef" height="280px" width="100%" />
        </ChartPanel>
      </section>

      <section class="chart-grid">
        <ChartPanel
          :empty="isCountryTrendEmpty"
          :empty-text="$t('data-insights.coreMetrics.charts.noData')"
          :title="
            $t('data-insights.coreMetrics.charts.countrySuccessRateTrend')
          "
          height="320px"
          :pending="countryTrendLoading"
        >
          <template #extra>
            <div class="country-cancel-toggle">
              <span>{{
                $t('data-insights.coreMetrics.charts.showCancel')
              }}</span>
              <Switch v-model:checked="countryTrendShowCancel" size="small" />
            </div>
          </template>
          <EchartsUI ref="countryRef" height="320px" width="100%" />
        </ChartPanel>
      </section>

      <TransactionTable
        :exporting="exportLoading"
        :loading="pageLoading"
        :page-num="pageNum"
        :page-size="pageSize"
        :rows="transactionRows"
        :total="transactionTotal"
        @export="handleExportTransactions"
        @page-change="handleTablePageChange"
        @refresh="fetchTransactions"
      />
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

.page-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0;
}

.page-heading h1 {
  margin: 0;
  color: #1d2939;
  font-weight: 700;
}

.page-heading h1 {
  font-size: 20px;
  line-height: 1.4;
}

.page-heading p {
  margin: 4px 0 0;
  color: #667085;
  font-size: 13px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(var(--kpi-columns, 6), minmax(0, 1fr));
  gap: 10px;
}

.chart-grid {
  display: grid;
  gap: 10px;
}

.two-columns {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}

.country-cancel-toggle {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: #667085;
  font-size: 12px;
}

:global(.core-metrics-tooltip) {
  z-index: 3000 !important;
  max-width: min(420px, calc(100vw - 32px));
  white-space: normal;
}

:global(.core-metrics-tooltip-row) {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: 8px;
  line-height: 1.5;
}

:global(.core-metrics-tooltip-label) {
  color: #667085;
}

:global(.core-metrics-tooltip-value) {
  overflow-wrap: anywhere;
  color: #1d2939;
}

.metric-tip-icon {
  color: #98a2b3;
  cursor: help;
  font-size: 13px;
}

.metric-tip-icon:hover {
  color: #ff8a3d;
}

@media (max-width: 1180px) {
  .kpi-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }

  .two-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  :global(.data-insights-page) {
    padding: 12px;
  }

  .data-insights-shell {
    max-width: none;
  }

  .page-heading {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
  }

  .filter-control,
  .date-control {
    width: 100%;
  }

  .kpi-grid,
  .two-columns {
    grid-template-columns: 1fr;
  }
}
</style>

import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

const Api = {
  channelComparison: '/platform/data-insights/core-metrics/channel-comparison',
  chargebackRate: '/platform/data-insights/core-metrics/chargeback-rate',
  checkoutFunnel: '/platform/data-insights/core-metrics/checkout-funnel',
  checkoutConversionRate:
    '/platform/data-insights/core-metrics/checkout-conversion-rate',
  countrySuccessRateTrend:
    '/platform/data-insights/core-metrics/country-success-rate-trend',
  failureReasons: '/platform/data-insights/core-metrics/failure-reasons',
  failureRecoveryRate:
    '/platform/data-insights/core-metrics/failure-recovery-rate',
  gmv: '/platform/data-insights/core-metrics/gmv',
  paymentSuccessRate:
    '/platform/data-insights/core-metrics/payment-success-rate',
  refundRate: '/platform/data-insights/core-metrics/refund-rate',
  transactions: '/platform/data-insights/core-metrics/transactions',
  transactionsExport:
    '/platform/data-insights/core-metrics/transactions/export',
  trend: '/platform/data-insights/core-metrics/trend',
};

const CORE_METRICS_EXPORT_TIMEOUT_MS = 120 * 1000;
const CORE_METRICS_QUERY_TIMEOUT_MS = 60 * 1000;

export interface CoreMetricsQuery {
  cardScheme?: string;
  channel?: string;
  country?: string;
  currency?: string;
  dedup?: string;
  endTime?: string;
  isRetry?: 0 | 1;
  paymentMethod?: string;
  startTime?: string;
  timeGrain?: 'HOUR' | 'MINUTE';
}

export interface CoreMetricsMetric {
  cancelOrderCount?: null | number;
  currency?: null | string;
  denominator?: null | number;
  numerator?: null | number;
  paymentOrderCount?: null | number;
  value?: null | number;
  visible?: boolean | null;
}

export interface CoreMetricsTrend {
  cancelOrderCount?: number;
  date: string;
  paymentOrderCount: number;
  paymentSuccessRate: number;
  successOrderCount: number;
}

export interface CoreMetricsChannelComparison {
  cancelOrderCount?: number;
  channel: string;
  paymentOrderCount: number;
  paymentSuccessRate: number;
  successOrderCount: number;
}

export interface CoreMetricsCountryTrend {
  cancelOrderCount: number;
  country: string;
  date: string;
  paymentOrderCount: number;
  paymentSuccessRate: number;
  successOrderCount: number;
}

export interface CoreMetricsFailureReason {
  code: string;
  failureCount: number;
  message?: null | string;
}

export interface CoreMetricsFunnelStep {
  label?: null | string;
  overallRate?: null | number;
  sortOrder?: null | number;
  step: string;
  stepRate?: null | number;
  value: number;
}

export interface CoreMetricsTransaction {
  amount: number;
  channel: string;
  channelTransactionId?: null | string;
  country?: null | string;
  cardScheme?: null | string;
  customerEmail?: null | string;
  customerId?: null | string;
  currency: string;
  executionDetailId?: null | string;
  failureReason?: null | string;
  flag3DS?: null | number;
  ipCountry?: null | string;
  issuerRegion?: null | string;
  merchantOrderId?: null | string;
  orderId: string;
  orderTime: string;
  paymentDetailStatus?: null | number;
  paymentId?: null | string;
  paymentMethod: string;
  paymentStatus: number;
  priceId?: null | string;
  productId?: null | string;
  retry?: boolean | null;
  routingStrategyName?: null | string;
  transactionMode?: null | string;
  cardLastFour?: null | string;
}

function queryAnalytics<T>(
  url: string,
  params?: CoreMetricsQuery,
  fallback?: T,
) {
  return requestClient
    .post<T>(url, params ?? {}, {
      errorMessageMode: 'none',
      timeout: CORE_METRICS_QUERY_TIMEOUT_MS,
    })
    .then((result) => (result === undefined ? (fallback as T) : result));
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

function queryMetric(url: string, params: CoreMetricsQuery) {
  return queryAnalytics<CoreMetricsMetric>(url, params, emptyMetric());
}

export function getCoreMetricsPaymentSuccessRate(params: CoreMetricsQuery) {
  return queryMetric(Api.paymentSuccessRate, params);
}

export function getCoreMetricsChargebackRate(params: CoreMetricsQuery) {
  return queryMetric(Api.chargebackRate, params);
}

export function getCoreMetricsRefundRate(params: CoreMetricsQuery) {
  return queryMetric(Api.refundRate, params);
}

export function getCoreMetricsCheckoutConversionRate(params: CoreMetricsQuery) {
  return queryMetric(Api.checkoutConversionRate, params);
}

export function getCoreMetricsFailureRecoveryRate(params: CoreMetricsQuery) {
  return queryMetric(Api.failureRecoveryRate, params);
}

export function getCoreMetricsGmv(params: CoreMetricsQuery) {
  return queryMetric(Api.gmv, params);
}

export function getCoreMetricsTrend(params: CoreMetricsQuery) {
  return queryAnalytics<CoreMetricsTrend[]>(Api.trend, params, []);
}

export function getCoreMetricsChannelComparison(params: CoreMetricsQuery) {
  return queryAnalytics<CoreMetricsChannelComparison[]>(
    Api.channelComparison,
    params,
    [],
  );
}

export function getCoreMetricsCountrySuccessRateTrend(
  params: CoreMetricsQuery,
) {
  return queryAnalytics<CoreMetricsCountryTrend[]>(
    Api.countrySuccessRateTrend,
    params,
    [],
  );
}

export function getCoreMetricsFailureReasons(params: CoreMetricsQuery) {
  return queryAnalytics<CoreMetricsFailureReason[]>(
    Api.failureReasons,
    params,
    [],
  );
}

export function getCoreMetricsCheckoutFunnel(params: CoreMetricsQuery) {
  return queryAnalytics<CoreMetricsFunnelStep[]>(
    Api.checkoutFunnel,
    params,
    [],
  );
}

export function getCoreMetricsTransactions(
  params: CoreMetricsQuery & { pageNum: number; pageSize: number },
) {
  const { pageNum, pageSize, ...body } = params;
  return requestClient.post<PageResult<CoreMetricsTransaction>>(
    Api.transactions,
    body,
    {
      errorMessageMode: 'none',
      params: { pageNum, pageSize },
      timeout: CORE_METRICS_QUERY_TIMEOUT_MS,
    },
  );
}

export function exportCoreMetricsTransactions(params: CoreMetricsQuery) {
  return requestClient.post<Blob>(Api.transactionsExport, params, {
    isTransformResponse: false,
    responseType: 'blob',
    timeout: CORE_METRICS_EXPORT_TIMEOUT_MS,
  });
}

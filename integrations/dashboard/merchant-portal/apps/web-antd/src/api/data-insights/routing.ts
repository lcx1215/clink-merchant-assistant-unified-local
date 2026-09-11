import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

const Api = {
  channelSuccessRate:
    '/platform/data-insights/routing-strategy/channel-success-rate',
  overview: '/platform/data-insights/routing-strategy/overview',
  strategyHitDistribution:
    '/platform/data-insights/routing-strategy/strategy-hit-distribution',
  strategyOptions: '/platform/data-insights/routing-strategy/strategy-options',
  trend: '/platform/data-insights/routing-strategy/trend',
};

const ROUTING_QUERY_TIMEOUT_MS = 60 * 1000;

export interface RoutingAnalysisQuery {
  cardScheme?: string;
  channel?: string;
  country?: string;
  currency?: string;
  endTime?: string;
  paymentMethod?: string;
  pageNum?: number;
  pageSize?: number;
  routingStrategyId?: string;
  startTime?: string;
  timeGrain?: 'day' | 'month' | 'week';
}

export interface RoutingAnalysisOverview {
  firstAttemptCancelCount?: null | number;
  firstAttemptOrderCount?: null | number;
  firstAttemptSuccessCount?: null | number;
  firstAttemptSuccessRate?: null | number;
  recoveredOrderCount?: null | number;
  recoveredOrderRate?: null | number;
  ruleHitOrderCount?: null | number;
  ruleHitRate?: null | number;
  secondAttemptCancelCount?: null | number;
  secondAttemptOrderCount?: null | number;
  secondAttemptSuccessCount?: null | number;
  secondAttemptSuccessRate?: null | number;
  totalOrderCount?: null | number;
}

export interface RoutingAnalysisTrend {
  date: string;
  firstAttemptSuccessCount?: null | number;
  firstAttemptSuccessRate?: null | number;
  recoveredOrderCount?: null | number;
  recoveredOrderRate?: null | number;
  ruleHitOrderCount?: null | number;
  ruleHitRate?: null | number;
  secondAttemptSuccessCount?: null | number;
  secondAttemptSuccessRate?: null | number;
  totalOrderCount?: null | number;
}

export interface RoutingAnalysisStrategyHit {
  cancelOrderCount?: null | number;
  firstAttemptCancelCount?: null | number;
  firstAttemptOrderCount?: null | number;
  firstAttemptSuccessCount?: null | number;
  firstAttemptSuccessRate?: null | number;
  hitOrderCount?: null | number;
  hitRate?: null | number;
  recoveredOrderCount?: null | number;
  routingStrategyId: string;
  routingStrategyName?: null | string;
  secondAttemptCancelCount?: null | number;
  secondAttemptOrderCount?: null | number;
  secondAttemptSuccessCount?: null | number;
  secondAttemptSuccessRate?: null | number;
  successOrderCount?: null | number;
  successRate?: null | number;
}

export interface RoutingStrategyOptionSource {
  routingStrategyId: string;
  routingStrategyName?: null | string;
}

export interface RoutingAnalysisChannelSuccess {
  attemptCount?: null | number;
  cancelAttemptCount?: null | number;
  channel: string;
  orderCount?: null | number;
  successAttemptCount?: null | number;
  successRate?: null | number;
}

function queryRouting<T>(
  url: string,
  params?: RoutingAnalysisQuery,
  fallback?: T,
) {
  return requestClient
    .get<T>(url, {
      errorMessageMode: 'none',
      params: params ?? {},
      timeout: ROUTING_QUERY_TIMEOUT_MS,
    })
    .then((result) => (result === undefined ? (fallback as T) : result));
}

export function getRoutingAnalysisOverview(params: RoutingAnalysisQuery) {
  return queryRouting<RoutingAnalysisOverview>(Api.overview, params, {});
}

export function getRoutingAnalysisTrend(params: RoutingAnalysisQuery) {
  return queryRouting<RoutingAnalysisTrend[]>(Api.trend, params, []);
}

export function getRoutingAnalysisStrategyHitDistribution(
  params: RoutingAnalysisQuery,
) {
  return queryRouting<PageResult<RoutingAnalysisStrategyHit>>(
    Api.strategyHitDistribution,
    params,
    { rows: [], total: 0 },
  );
}

export function getRoutingAnalysisChannelSuccessRate(
  params: RoutingAnalysisQuery,
) {
  return queryRouting<RoutingAnalysisChannelSuccess[]>(
    Api.channelSuccessRate,
    params,
    [],
  );
}

export function getRoutingStrategyOptionSources() {
  return requestClient.get<RoutingStrategyOptionSource[]>(Api.strategyOptions, {
    errorMessageMode: 'none',
    timeout: ROUTING_QUERY_TIMEOUT_MS,
  });
}

import type { PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

const Api = {
  dispositionDistribution:
    '/platform/data-insights/risk-analysis/disposition-distribution',
  overview: '/platform/data-insights/risk-analysis/overview',
  ruleHitRanking: '/platform/data-insights/risk-analysis/rule-hit-ranking',
  ruleOptions: '/platform/data-insights/risk-analysis/rule-options',
  trend: '/platform/data-insights/risk-analysis/trend',
};

const RISK_QUERY_TIMEOUT_MS = 60 * 1000;

export interface RiskAnalysisQuery {
  action?: string;
  country?: string;
  endTime?: string;
  pageNum?: number;
  pageSize?: number;
  ruleId?: string;
  startTime?: string;
  timeGrain?: 'day' | 'month' | 'week';
}

export interface RiskAnalysisOverview {
  approveCount?: null | number;
  approveRate?: null | number;
  evaluationCount?: null | number;
  hitCount?: null | number;
  hitRate?: null | number;
  rejectCount?: null | number;
  rejectRate?: null | number;
  request3dsCount?: null | number;
  reviewCount?: null | number;
  reviewRate?: null | number;
  threeDsPassCount?: null | number;
  threeDsPassRate?: null | number;
}

export interface RiskAnalysisTrend {
  date: string;
  evaluationCount?: null | number;
  hitCount?: null | number;
  rejectCount?: null | number;
  request3dsCount?: null | number;
  reviewCount?: null | number;
}

export interface RiskAnalysisRuleHit {
  approveCount?: null | number;
  evaluationCount?: null | number;
  hitCount?: null | number;
  hitRate?: null | number;
  rejectCount?: null | number;
  request3dsCount?: null | number;
  reviewCount?: null | number;
  ruleId: string;
  ruleName?: null | string;
  source?: null | string;
  status?: null | string;
  threeDsPassCount?: null | number;
  threeDsPassRate?: null | number;
}

export interface RiskAnalysisDisposition {
  action: string;
  count?: null | number;
  rate?: null | number;
}

export interface RiskRuleOptionSource {
  ruleId: string;
  ruleName?: null | string;
  source?: null | string;
  status?: null | string;
}

function queryRisk<T>(url: string, params?: RiskAnalysisQuery, fallback?: T) {
  return requestClient
    .get<T>(url, {
      errorMessageMode: 'none',
      params: params ?? {},
      timeout: RISK_QUERY_TIMEOUT_MS,
    })
    .then((result) => (result === undefined ? (fallback as T) : result));
}

export function getRiskAnalysisOverview(params: RiskAnalysisQuery) {
  return queryRisk<RiskAnalysisOverview>(Api.overview, params, {});
}

export function getRiskAnalysisTrend(params: RiskAnalysisQuery) {
  return queryRisk<RiskAnalysisTrend[]>(Api.trend, params, []);
}

export function getRiskAnalysisRuleHitRanking(params: RiskAnalysisQuery) {
  return queryRisk<PageResult<RiskAnalysisRuleHit>>(
    Api.ruleHitRanking,
    params,
    {
      rows: [],
      total: 0,
    },
  );
}

export function getRiskAnalysisDispositionDistribution(
  params: RiskAnalysisQuery,
) {
  return queryRisk<RiskAnalysisDisposition[]>(
    Api.dispositionDistribution,
    params,
    [],
  );
}

export function getRiskRuleOptionSources() {
  return queryRisk<RiskRuleOptionSource[]>(Api.ruleOptions, undefined, []);
}

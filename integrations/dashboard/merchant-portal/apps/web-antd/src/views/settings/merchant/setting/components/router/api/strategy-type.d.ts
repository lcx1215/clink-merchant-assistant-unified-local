export interface Condition {
  paymentMethodTypeList: string[];
  currencyList: string[];
  acquirerCountryList: string[];
  cardBindingReason: string;
  cardUsage: string[];
  cardTypeList: string[];
  cardBinPrefixList: string[];
  issuerCountryList: string[];
  ipCountryList: string[];
}

export interface TrafficPercentageEntityList {
  channelCode: string;
  channelAlias: string;
  percentage: number;
}

export interface RouteStrategyInfoData {
  routingStrategyId: string;
  conditions: Condition;
  trafficPercentageEntityList: TrafficPercentageEntityList[];
  ext?: RoutingStrategyExt | string;
  priority: number;
  /**
   * 是否启用，0 表示不参与路由匹配；历史数据未返回时按启用处理
   */
  isActive?: number;
  /**
   * 是否为默认策略
   */
  defaultRouteFallback: boolean;
  routingStrategyName: string;
}

export interface VisualCondition {
  field: string;
  operator: 'EQ' | 'IN' | 'NOT_EQ' | 'NOT_IN';
  values: string[];
}

export interface FailureStrategy {
  type: 'error-codes' | 'none' | 'smart-retry';
  retryableInternalCodes?: string[];
  fallbackAllocation?: TrafficPercentageEntityList[];
}

export interface VisualAllocation extends TrafficPercentageEntityList {
  failureStrategy: FailureStrategy;
}

export interface VisualRouteFlow {
  conditions: VisualCondition[];
  allocation: VisualAllocation[];
}

export interface RoutingStrategyExt {
  ruleVersion?: 'VISUAL_FLOW_V1' | string;
  paymentMethodType?: string;
  flow?: VisualRouteFlow;
}

export type RoutingVisualFlowMode = 'visual';

export interface RoutingVisualFlowModeInfo {
  mode: RoutingVisualFlowMode;
  effectiveMode: RoutingVisualFlowMode;
  visualFlowEnabled: boolean;
  inWhitelist: boolean;
  visualOnly?: boolean;
}

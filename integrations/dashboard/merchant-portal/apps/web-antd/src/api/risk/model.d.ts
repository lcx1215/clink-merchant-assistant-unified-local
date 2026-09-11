/**
 * 商户风控配置模块 TypeScript 模型。
 * 字段名与后端 VO 严格对齐（clink-api-risk 的 BO/VO + Decision 枚举字符串值）。
 */

export type RuleType = 'FREQUENCY' | 'LIST';
export type RuleAction = 'ALLOW' | 'REJECT' | 'REQUEST_3DS';
export type RiskDecisionSource = 'MERCHANT_RULE' | 'PLATFORM_DEFAULT';
export type BlockDurationUnit = 'DAY' | 'HOUR' | 'MINUTE' | 'PERMANENT';
export type ListType = 'BLACK' | 'WHITE';
export type ListDimension =
  | 'BIN'
  | 'CUSTOMER_ID'
  | 'DEVICE_FINGERPRINT'
  | 'EMAIL'
  | 'IP';
export type FrequencyDimension =
  | 'CARD'
  | 'CUSTOMER_ID'
  | 'DEVICE'
  | 'EMAIL'
  | 'IP';
export type FrequencyMetric = 'AMOUNT_SUM' | 'ANY_PAYMENT_COUNT' | 'FAIL_COUNT';
export type WindowUnit = 'DAY' | 'HOUR' | 'MINUTE';

/** 后端 PageVo<T>（不用 common.PageResult，因为分页字段命名不同） */
export interface PageVo<T> {
  records: T[];
  total: number;
  page: number;
  size: number;
}

/** 后端 CursorPageVo<T>，用于命中记录游标分页 */
export interface CursorPageVo<T> {
  records: T[];
  hasMore: boolean;
  nextCursor?: string;
}

export interface ListPayload {
  dimension: ListDimension;
  values: string[];
  displayValues?: string[];
}

export interface FrequencyPayload {
  window: number;
  windowUnit: WindowUnit;
  dimension: FrequencyDimension;
  threshold: number;
  metric: FrequencyMetric;
  /** 仅 metric=AMOUNT_SUM 时填 */
  amountThreshold?: number;
  /** 仅 ruleType=FREQUENCY 且 action=REJECT 时填 */
  blockDuration?: number;
  /** 仅 ruleType=FREQUENCY 且 action=REJECT 时填 */
  blockDurationUnit?: BlockDurationUnit;
}

export interface MerchantRule {
  ruleId?: string;
  tenantId?: string;
  priority?: number;
  name: string;
  ruleType: RuleType;
  action: RuleAction;
  enabled?: boolean;
  status?: 'active' | 'deleted';
  listPayload?: ListPayload;
  frequencyPayload?: FrequencyPayload;
  /** 后端 list() 实时聚合返回 */
  hitCount7d?: number;
  createdBy?: string;
  createdAt?: string;
  updatedBy?: string;
  updatedAt?: string;
}

export interface RuleQuery {
  ruleType?: RuleType;
  action?: RuleAction;
  enabled?: boolean;
  nameKeyword?: string;
  page?: number;
  size?: number;
}

export interface ListEntry {
  entryId?: string;
  tenantId?: string;
  listType: ListType;
  dimension: ListDimension;
  value: string;
  displayValue?: string;
  reason?: string;
  status?: 'active' | 'deleted';
  createdBy?: string;
  createdAt?: string;
}

export interface ListQuery {
  listType?: ListType;
  dimension?: ListDimension;
  keyword?: string;
  page?: number;
  size?: number;
}

export interface ListSummary {
  blackCount: number;
  whiteCount: number;
}

export interface RiskHit {
  evaluatedAt: string;
  paymentExecutionDetailId: string;
  orderId?: string;
  matchedRuleId?: string;
  matchedRuleName?: string;
  action?: RuleAction;
  decisionSource?: RiskDecisionSource;
  orderAmount?: number;
  currency?: string;
  billingCountry?: string;
  orderStatus?: string;
}

export interface RiskHitQuery {
  ruleId?: string;
  action?: RuleAction;
  orderId?: string;
  /** YYYY-MM-DD */
  date?: string;
  /** 游标，首页不传，翻页时传上一页返回的 nextCursor */
  cursor?: string;
  size?: number;
}

export interface RiskHitDetail {
  // 订单信息
  paymentExecutionDetailId: string;
  orderId?: string;
  orderAmount?: number;
  currency?: string;
  billingCountry?: string;
  evaluatedAt: string;
  orderStatus?: string;
  // 支付信息
  cardBrand?: string;
  last4?: string;
  issuingCountry?: string;
  email?: string;
  ip?: string;
  // 规则评估
  matchedRuleId?: string;
  matchedRuleName?: string;
  action?: RuleAction;
  paymentSuccess?: boolean;
  paymentResultTime?: string;
  /** 后端派生字段：success / failed / pending */
  orderOutcome?: 'failed' | 'pending' | 'success';
  falsePositiveMarked?: boolean;
}

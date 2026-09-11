/** 订阅周期 */
export type RenewRetryInterval =
  | 'half_year'
  | 'month'
  | 'quarter'
  | 'week'
  | 'year';

/** 单条订阅周期的重试规则 */
export interface RenewRetryRuleBo {
  /** 订阅周期：week、month、quarter、half_year、year */
  interval: RenewRetryInterval;
  /** 最大重试期限（天） */
  retryDeadlineDays: number;
  /** 重试频率（分钟） */
  retryFrequencyMinutes: number;
}

/** 重试模式：default 走系统默认策略；custom 走商户自定义规则 */
export type RenewRetryPlanMode = 'custom' | 'default';

/** 续订重试计划业务对象（add / edit / list query 共用） */
export interface RenewRetryPlanBo {
  createBy?: string;
  createTime?: string;
  updateBy?: string;
  updateTime?: string;
  params?: Record<string, any>;
  planId?: string;
  merchantId?: string;
  /** 0 未启用 / 1 启用 */
  status?: number;
  /** 重试模式：default / custom */
  mode?: RenewRetryPlanMode;
  isDeleted?: number;
  /** custom 模式下必填；default 模式可省略 */
  ruleList?: RenewRetryRuleBo[];
  planName: string;
}

/** 续订重试计划响应 VO */
export interface RenewRetryPlanVo {
  createBy?: string;
  createTime?: string;
  updateBy?: string;
  updateTime?: string;
  params?: Record<string, any>;
  tenantId?: string;
  planId: string;
  merchantId?: string;
  planName: string;
  /** 0 未启用 / 1 启用 */
  status?: number;
  /** 重试模式：default / custom（后端保证返回） */
  mode: RenewRetryPlanMode;
  isDeleted?: number;
  ruleList?: RenewRetryRuleBo[];
}

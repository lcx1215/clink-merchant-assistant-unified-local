import type {
  RenewRetryInterval,
  RenewRetryRuleBo,
} from '#/api/subscription/renew-retry-plan/model';

import { $t } from '@vben/locales';

export interface CycleRule {
  /** 后端订阅周期枚举 */
  key: RenewRetryInterval;
  /** 订阅周期 i18n key */
  label: string;
  /** 最大重试期限（天） */
  maxRetryDays: number;
  /** 重试期限可选项（value 单位：天） */
  retryDurationOptions: Array<{ label: string; value: number }>;
  /** 重试频率可选项（value 单位：分钟） */
  retryFrequencyOptions: Array<{ label: string; value: number }>;
}

const HOUR_MIN = 60;
export const DAY_MIN = 24 * HOUR_MIN;

function hours(n: number) {
  return {
    label: `${n} ${$t('subscriptions.settings.hour', n)}`,
    value: n * HOUR_MIN,
  };
}

function freqDays(n: number) {
  return {
    label: `${n} ${$t('subscriptions.settings.day', n)}`,
    value: n * DAY_MIN,
  };
}

function durationDays(n: number) {
  return {
    label: `${n} ${$t('subscriptions.settings.day', n)}`,
    value: n,
  };
}

/**
 * 续订重试规则配置：
 * - 每周：最大期限 3 天，频率 6/12/24 小时
 * - 每月：最大期限 15 天，频率 6/12/24 小时、3 天、5 天
 * - 每季度/半年/每年：最大期限 30 天，频率 6/12/24 小时、3/5/10 天
 */
export function getCycleRules(): CycleRule[] {
  const longCycleDurationOptions = [
    durationDays(3),
    durationDays(5),
    durationDays(7),
    durationDays(10),
    durationDays(15),
    durationDays(20),
    durationDays(30),
  ];
  const longCycleFrequencyOptions = [
    hours(6),
    hours(12),
    hours(24),
    freqDays(3),
    freqDays(5),
    freqDays(10),
  ];

  return [
    {
      key: 'week',
      label: 'subscriptions.settings.cycleWeek',
      maxRetryDays: 3,
      retryDurationOptions: [durationDays(1), durationDays(2), durationDays(3)],
      retryFrequencyOptions: [hours(6), hours(12), hours(24)],
    },
    {
      key: 'month',
      label: 'subscriptions.settings.cycleMonth',
      maxRetryDays: 15,
      retryDurationOptions: [
        durationDays(3),
        durationDays(5),
        durationDays(7),
        durationDays(10),
        durationDays(15),
      ],
      retryFrequencyOptions: [
        hours(6),
        hours(12),
        hours(24),
        freqDays(3),
        freqDays(5),
      ],
    },
    {
      key: 'quarter',
      label: 'subscriptions.settings.cycleQuarter',
      maxRetryDays: 30,
      retryDurationOptions: longCycleDurationOptions,
      retryFrequencyOptions: longCycleFrequencyOptions,
    },
    {
      key: 'half_year',
      label: 'subscriptions.settings.cycleHalfYear',
      maxRetryDays: 30,
      retryDurationOptions: longCycleDurationOptions,
      retryFrequencyOptions: longCycleFrequencyOptions,
    },
    {
      key: 'year',
      label: 'subscriptions.settings.cycleYear',
      maxRetryDays: 30,
      retryDurationOptions: longCycleDurationOptions,
      retryFrequencyOptions: longCycleFrequencyOptions,
    },
  ];
}

/** 前端编辑态的单条规则（允许未选） */
export interface RetryRuleFormItem {
  interval: RenewRetryInterval;
  retryDeadlineDays?: number;
  retryFrequencyMinutes?: number;
}

/** 重试模式：系统默认 / 自定义 */
export type RetryMode = 'custom' | 'default';

export type { RenewRetryInterval, RenewRetryRuleBo };

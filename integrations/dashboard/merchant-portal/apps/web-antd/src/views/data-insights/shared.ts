import dayjs, { type Dayjs } from 'dayjs';

export const insightColors = {
  axisText: '#667085',
  danger: '#f04438',
  neutral: '#98a2b3',
  orderBar: '#6bb8ff',
  primary: '#2e90fa',
  purple: '#7a5af8',
  recovery: '#12b76a',
  splitLine: '#f1f4f8',
  stroke: '#e4e7ec',
  success: '#16a34a',
  successSoft: '#8bd8be',
  trendOrange: '#ff7a45',
  warning: '#ff8a3d',
  warningDark: '#f97316',
} as const;

export const insightChartPalette = [
  insightColors.primary,
  insightColors.success,
  insightColors.warning,
  insightColors.purple,
  insightColors.recovery,
  insightColors.danger,
  insightColors.orderBar,
  insightColors.neutral,
] as const;

export function normalizeInsightDateRange(value: unknown): [Dayjs, Dayjs] {
  if (
    Array.isArray(value) &&
    value.length === 2 &&
    dayjs.isDayjs(value[0]) &&
    dayjs.isDayjs(value[1])
  ) {
    return [value[0], value[1]];
  }

  return [dayjs().subtract(6, 'day'), dayjs()];
}

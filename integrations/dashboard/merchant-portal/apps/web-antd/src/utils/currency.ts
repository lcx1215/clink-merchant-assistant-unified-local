import BigDecimal from 'decimal.js';

import { currencyOptions } from '#/views/product/currency';

interface FormatCurrencyAmountOptions {
  /**
   * 是否添加千分位分隔符
   * @default true
   */
  addSeparator?: boolean;
}

/**
 * 根据币种格式化金额  默认**保留两位**
 * 日元和韩元不需要小数位 根据`currencyOptions`中的小数位定义
 * @param amount 金额
 * @param currency 币种(可选)
 * @returns 格式化后的string
 */
export function formatCurrencyAmount(
  amount: number,
  currency?: string,
  options?: FormatCurrencyAmountOptions,
) {
  // 不为数字 直接返回
  if (typeof amount !== 'number') {
    console.warn('formatCurrencyAmount amount 不是数字');
    return amount;
  }
  // 默认保留两位小数
  let decimalPlaces = 2;
  const found = currencyOptions.find((item) => item.value === currency);
  if (found) {
    decimalPlaces = found.minUnit;
  }

  // 强制两位小数 不进行四舍五入
  const v = new BigDecimal(amount)
    // 保留小数位 进行截断操作
    .toDecimalPlaces(decimalPlaces, BigDecimal.ROUND_DOWN)
    // 可能会进行补0处理
    .toFixed(decimalPlaces);

  const { addSeparator = true } = options ?? {};
  // 添加千分位分隔符
  if (addSeparator) {
    return withThousandsSeparator(v);
  }
  return v;
}

/**
 * 给数字字符串添加千分位分隔符
 * @param numStr 数字字符串 需要保证合法 函数内只会处理正常情况
 * @returns str
 */
export function withThousandsSeparator(numStr: string): string {
  // 处理负数和小数
  const isNegative = numStr.startsWith('-');
  const [integerPart, decimalPart] = (
    isNegative ? numStr.slice(1) : numStr
  ).split('.');

  if (!integerPart) {
    return numStr;
  }

  // 核心逻辑：整数部分添加千位分隔符
  const formattedInteger =
    integerPart.replaceAll(/\B(?=(\d{3})+(?!\d))/g, ',') || '0';

  // 重组结果（保留小数和负号）
  return (
    (isNegative ? '-' : '') +
    formattedInteger +
    (decimalPart ? `.${decimalPart}` : '')
  );
}

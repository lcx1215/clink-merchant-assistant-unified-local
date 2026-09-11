/* eslint-disable test/no-identical-title */

import { describe, expect, it } from 'vitest';

import { formatCurrencyAmount, withThousandsSeparator } from '../currency';

describe('formatCurrencyAmount', () => {
  it('测试null/undefined', () => {
    expect(formatCurrencyAmount(null as any)).toBe(null);
    expect(formatCurrencyAmount(undefined as any)).toBe(undefined);
  });

  it('测试string情况 直接返回', () => {
    expect(formatCurrencyAmount('2222' as any)).toBe('2222');
    expect(formatCurrencyAmount('wrong number' as any)).toBe('wrong number');
  });

  // 测试无小数货币 (KRW/JPY)
  it('should remove decimals for KRW', () => {
    expect(formatCurrencyAmount(12_345.678, 'KRW')).toBe('12,345');
    expect(formatCurrencyAmount(100.999, 'KRW')).toBe('100');
    expect(formatCurrencyAmount(0.5, 'KRW')).toBe('0');
  });

  it('should remove decimals for JPY', () => {
    expect(formatCurrencyAmount(9876.543, 'JPY')).toBe('9,876');
    expect(formatCurrencyAmount(250.1, 'JPY')).toBe('250');
    expect(formatCurrencyAmount(-300.999, 'JPY')).toBe('-300');
  });

  // 测试保留两位小数的货币
  it('should keep 2 decimals with truncation for USD', () => {
    expect(formatCurrencyAmount(123.4567, 'USD')).toBe('123.45');
    expect(formatCurrencyAmount(99.999, 'USD')).toBe('99.99');
    expect(formatCurrencyAmount(50, 'USD')).toBe('50.00');
  });

  it('should keep 2 decimals with truncation for EUR', () => {
    expect(formatCurrencyAmount(78.9123, 'EUR')).toBe('78.91');
    expect(formatCurrencyAmount(-45.678, 'EUR')).toBe('-45.67');
    expect(formatCurrencyAmount(0.001, 'EUR')).toBe('0.00');
  });

  // 测试默认行为（无货币参数）
  it('should use 2 decimals by default', () => {
    expect(formatCurrencyAmount(123.456)).toBe('123.45');
    expect(formatCurrencyAmount(100)).toBe('100.00');
    expect(formatCurrencyAmount(-25.555)).toBe('-25.55');
  });

  // 测试未知货币
  it('should fallback to 2 decimals for unknown currencies', () => {
    expect(formatCurrencyAmount(55.555, 'CAD')).toBe('55.55');
    expect(formatCurrencyAmount(33.333, 'AUD')).toBe('33.33');
  });

  // 测试边界值
  it('should handle zero and negative values', () => {
    expect(formatCurrencyAmount(0, 'KRW')).toBe('0');
    expect(formatCurrencyAmount(0, 'USD')).toBe('0.00');
    expect(formatCurrencyAmount(-123.456, 'JPY')).toBe('-123');
    expect(formatCurrencyAmount(-78.912, 'EUR')).toBe('-78.91');
  });
});

// 测试 withThousandsSeparator 函数
describe('withThousandsSeparator', () => {
  it('正整数添加千分位分隔符', () => {
    expect(withThousandsSeparator('1234567')).toBe('1,234,567');
    expect(withThousandsSeparator('1000000')).toBe('1,000,000');
    expect(withThousandsSeparator('500')).toBe('500');
  });

  it('小数添加千分位分隔符', () => {
    expect(withThousandsSeparator('1234567.89')).toBe('1,234,567.89');
    expect(withThousandsSeparator('1000.5')).toBe('1,000.5');
  });

  it('负数添加千分位分隔符', () => {
    expect(withThousandsSeparator('-1234567')).toBe('-1,234,567');
    expect(withThousandsSeparator('-1234.56')).toBe('-1,234.56');
  });

  it('整数部分为0的小数', () => {
    expect(withThousandsSeparator('0.123')).toBe('0.123');
    expect(withThousandsSeparator('0')).toBe('0');
  });

  it('保留尾部小数0', () => {
    expect(withThousandsSeparator('123.0')).toBe('123.0');
    expect(withThousandsSeparator('123.00')).toBe('123.00');
  });

  it('边界和特殊情况', () => {
    expect(withThousandsSeparator('')).toBe('');
    expect(withThousandsSeparator('abc')).toBe('abc');
    expect(withThousandsSeparator('0.0000001')).toBe('0.0000001');
  });
});

// 测试 formatCurrencyAmount 函数
describe('formatCurrencyAmount', () => {
  it('处理非数字输入', () => {
    expect(formatCurrencyAmount('invalid' as any)).toBe('invalid');
    expect(formatCurrencyAmount(null as any)).toBe(null);
    expect(formatCurrencyAmount(undefined as any)).toBe(undefined);
  });

  it('默认行为（无币种）', () => {
    expect(formatCurrencyAmount(1234.5678)).toBe('1,234.56');
    expect(formatCurrencyAmount(10)).toBe('10.00');
  });

  it('不同币种的小数位处理', () => {
    // JPY 和 KRW 应该没有小数位
    expect(formatCurrencyAmount(1234.5678, 'JPY')).toBe('1,234');
    expect(formatCurrencyAmount(100.4, 'KRW')).toBe('100');

    // 其他币种保留两位小数
    expect(formatCurrencyAmount(1234.5678, 'USD')).toBe('1,234.56');
    expect(formatCurrencyAmount(10, 'EUR')).toBe('10.00');

    // 处理小数位截断（非四舍五入）
    expect(formatCurrencyAmount(99.999, 'USD')).toBe('99.99');
    expect(formatCurrencyAmount(100.999, 'JPY')).toBe('100');
  });

  it('负值处理', () => {
    expect(formatCurrencyAmount(-1234.56, 'USD')).toBe('-1,234.56');
    expect(formatCurrencyAmount(-100.555, 'JPY')).toBe('-100');
  });

  it('addSeparator 选项控制', () => {
    const options = { addSeparator: false };

    expect(formatCurrencyAmount(1_234_567.89, 'USD', options)).toBe(
      '1234567.89',
    );
    expect(formatCurrencyAmount(1000, 'JPY', options)).toBe('1000');
    expect(formatCurrencyAmount(-1234.56, 'EUR', options)).toBe('-1234.56');
  });

  it('小数末尾补零', () => {
    expect(formatCurrencyAmount(10, 'USD')).toBe('10.00');
    expect(formatCurrencyAmount(5.5, 'EUR')).toBe('5.50');
    expect(formatCurrencyAmount(7, 'CNY')).toBe('7.00');

    // 整数不需要补零的情况
    expect(formatCurrencyAmount(8, 'JPY')).toBe('8');
    expect(formatCurrencyAmount(9, 'KRW')).toBe('9');
  });
});

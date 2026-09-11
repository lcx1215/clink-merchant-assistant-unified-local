import { describe, expect, it } from 'vitest';

import { withThousandsSeparator } from '../currency';

describe('withThousandsSeparator', () => {
  it('整数部分需要分隔', () => {
    expect(withThousandsSeparator('1234567')).toBe('1,234,567');
    expect(withThousandsSeparator('1000000')).toBe('1,000,000');
    expect(withThousandsSeparator('999')).toBe('999');
    expect(withThousandsSeparator('1000')).toBe('1,000');
  });

  it('小数部分处理', () => {
    expect(withThousandsSeparator('1234.56')).toBe('1,234.56');
    expect(withThousandsSeparator('0.123')).toBe('0.123');
    expect(withThousandsSeparator('123456.789')).toBe('123,456.789');
  });

  it('负数处理', () => {
    expect(withThousandsSeparator('-1234567')).toBe('-1,234,567');
    expect(withThousandsSeparator('-1234.56')).toBe('-1,234.56');
    expect(withThousandsSeparator('-0.123')).toBe('-0.123');
    expect(withThousandsSeparator('-999')).toBe('-999');
  });

  it('边界值和特殊情况', () => {
    expect(withThousandsSeparator('0')).toBe('0');
    expect(withThousandsSeparator('')).toBe(''); // 空字符串返回自身
    expect(withThousandsSeparator('1')).toBe('1');
    expect(withThousandsSeparator('12')).toBe('12');
    expect(withThousandsSeparator('123')).toBe('123');
    expect(withThousandsSeparator('123456')).toBe('123,456');
  });

  it('大数字和小数组合', () => {
    expect(withThousandsSeparator('1234567890123456.789')).toBe(
      '1,234,567,890,123,456.789',
    );
    expect(withThousandsSeparator('999999999.999999')).toBe(
      '999,999,999.999999',
    );
  });
});

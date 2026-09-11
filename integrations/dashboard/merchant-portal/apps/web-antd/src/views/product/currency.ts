export const currencyOptions = [
  { label: 'USD', value: 'USD', minUnit: 2, symbol: '$' },
  { label: 'EUR', value: 'EUR', minUnit: 2, symbol: '€' },
  { label: 'JPY', value: 'JPY', minUnit: 0, symbol: '¥' },
  { label: 'GBP', value: 'GBP', minUnit: 2, symbol: '£' },
  { label: 'AUD', value: 'AUD', minUnit: 2, symbol: 'A$' },
  { label: 'CAD', value: 'CAD', minUnit: 2, symbol: 'C$' },
  { label: 'CNY', value: 'CNY', minUnit: 2, symbol: '¥' },
  { label: 'HKD', value: 'HKD', minUnit: 2, symbol: 'HK$' },
  { label: 'SGD', value: 'SGD', minUnit: 2, symbol: 'S$' },
  { label: 'KRW', value: 'KRW', minUnit: 0, symbol: '₩' },
  { label: 'AED', value: 'AED', minUnit: 2, symbol: 'د.إ' },
  { label: 'INR', value: 'INR', minUnit: 2, symbol: '₹' },
  { label: 'BRL', value: 'BRL', minUnit: 2, symbol: 'R$' },
  { label: 'IDR', value: 'IDR', minUnit: 0, symbol: 'Rp' },
  { label: 'PHP', value: 'PHP', minUnit: 2, symbol: '₱' },
  { label: 'THB', value: 'THB', minUnit: 2, symbol: '฿' },
  { label: 'MYR', value: 'MYR', minUnit: 2, symbol: 'RM' },
];

export function formatAmount(amount: string, minUnit: number): string {
  // 分割整数和小数部分
  const [integerPart, decimalPart = ''] = amount.split('.');

  // 处理小数部分：截断到 minUnit 位，不足则补零
  const truncatedDecimal = (decimalPart + '0'.repeat(minUnit)).slice(
    0,
    Math.max(0, minUnit),
  );

  // 组合结果（若 minUnit=0 则直接返回整数）
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  return minUnit > 0 ? `${integerPart}.${truncatedDecimal}` : integerPart!;
}

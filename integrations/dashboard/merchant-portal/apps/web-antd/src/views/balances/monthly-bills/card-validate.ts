import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';

dayjs.extend(customParseFormat);

export const CARD_EXPIRY_FORMAT = 'MM / YY';

/** 对齐 customer-portal 的银行卡有效期输入格式。 */
export function formatExpiryInput(input: string) {
  let digits = input.replaceAll(/\D/g, '').slice(0, 4);
  if (digits.length === 1 && Number(digits) > 1) {
    digits = `0${digits}`;
  }
  if (digits.startsWith('00')) {
    return '0';
  }
  if (digits.length >= 2 && Number(digits.slice(0, 2)) > 12) {
    digits = `0${digits}`.slice(0, 4);
  }
  if (digits.length < 2) {
    return digits;
  }
  const month = digits.slice(0, 2);
  const year = digits.slice(2);
  return `${month} / ${year}`;
}

/** 持卡人姓名只保留 Unicode 字母和空格；输入法组合期间允许临时引号。 */
export function sanitizeCardholderName(input: string, composing = false) {
  return input.replaceAll(composing ? /[^\p{L} ']/gu : /[^\p{L} ]/gu, '');
}

/**
 * Luhn 算法校验卡号（与 customer-portal src/utils/luhn.ts 一致）。
 * 移除非数字后按 Luhn 求和，能被 10 整除即有效。
 */
export function luhnCheck(input: string): boolean {
  const cleaned = input.replaceAll(/\D/g, '');
  if (cleaned.length === 0) {
    return false;
  }
  const digits = [...cleaned].map(Number).reverse();
  let sum = 0;
  let double = false;
  for (const value of digits) {
    let digit = value;
    // 从右数第二位起每隔一位翻倍，超 9 减 9
    if (double) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }
    sum += digit;
    double = !double;
  }
  return sum % 10 === 0;
}

interface CardScheme {
  /** 卡组织标识，与后端 cardScheme 对齐用 */
  type: string;
  /** 卡号前缀规则 */
  pattern: RegExp;
}

// 主流国际卡组织。命中仅用于品牌展示和 CVV 位数判断，卡号统一走通用长度。
const SCHEMES: CardScheme[] = [
  {
    type: 'amex',
    pattern: /^3[47]/,
  },
  {
    type: 'visa',
    pattern: /^4/,
  },
  {
    type: 'mastercard',
    pattern: /^(5[1-5]|2[2-7])/,
  },
  {
    type: 'discover',
    pattern: /^(6011|64[4-9]|65)/,
  },
  {
    type: 'diners',
    pattern: /^(36|38|30[0-5])/,
  },
  {
    type: 'jcb',
    pattern: /^35(2[89]|[3-8])/,
  },
  {
    type: 'unionpay',
    pattern: /^62/,
  },
];

/** 按卡号前缀识别卡组织，识别不出返回 null */
export function detectScheme(cardNumber: string): CardScheme | null {
  const num = cardNumber.replaceAll(/\D/g, '');
  return SCHEMES.find((s) => s.pattern.test(num)) ?? null;
}

export interface CardValidateError {
  field: 'cardNumber' | 'cvv' | 'expiry';
  /** i18n key（不含命名空间前缀 balance.monthlyBills.payment.） */
  messageKey: string;
}

export type CardFormField = CardValidateError['field'];

export function validateCardField(
  field: CardFormField,
  form: { cardNumber: string; cvv: string; expiry: string },
  expiryFormat = CARD_EXPIRY_FORMAT,
): CardValidateError | null {
  if (field === 'cardNumber') {
    const num = form.cardNumber.replaceAll(/\D/g, '');
    if (!luhnCheck(num) || num.length < 14 || num.length > 19) {
      return { field, messageKey: 'cardNumberInvalid' };
    }
    return null;
  }

  if (field === 'expiry') {
    let expiry = dayjs(form.expiry.trim(), expiryFormat);
    if (!expiry.isValid()) {
      return { field, messageKey: 'expiryInvalid' };
    }
    if (expiry.year() < 2000) {
      expiry = expiry.add(100, 'year');
    }
    return dayjs().subtract(1, 'day').isBefore(expiry)
      ? null
      : { field, messageKey: 'expiryExpired' };
  }

  const scheme = detectScheme(form.cardNumber);
  const cvvLength = form.cvv.trim().length;
  return cvvLength === (scheme?.type === 'amex' ? 4 : 3)
    ? null
    : { field, messageKey: 'cvvInvalid' };
}

/**
 * 校验加卡表单的卡号/有效期/CVV，返回第一条错误；全部通过返回 null。
 * @param form 加卡表单明文字段
 * @param form.cardNumber 卡号（可含空格）
 * @param form.cvv 安全码
 * @param form.expiry 有效期字符串
 * @param expiryFormat 有效期解析格式，默认 MM/YY
 */
export function validateCardForm(
  form: { cardNumber: string; cvv: string; expiry: string },
  expiryFormat = CARD_EXPIRY_FORMAT,
): CardValidateError | null {
  for (const field of ['cardNumber', 'expiry', 'cvv'] as const) {
    const error = validateCardField(field, form, expiryFormat);
    if (error) {
      return error;
    }
  }
  return null;
}

/* eslint-disable @typescript-eslint/no-non-null-assertion */
export function isValidAddress(str: string) {
  // 检查是否是IPv4地址
  if (isIPv4(str)) {
    return true;
  }

  // 检查是否是IPv4地址/数字
  const parts = str.split('/');
  if (parts.length !== 2) {
    return false;
  }

  const [ip, numStr] = parts;

  // 验证IPv4部分
  if (!isIPv4(ip!)) {
    return false;
  }

  // 验证数字部分
  return isValidNumber(numStr!);
}

export function isIPv4(ip: string) {
  const segments = ip.split('.');
  if (segments.length !== 4) {
    return false;
  }
  for (const seg of segments) {
    // 检查是否是纯数字
    if (!/^\d+$/.test(seg)) {
      return false;
    }
    // 检查前导零（如不允许"01"这样的形式）
    if (seg.length > 1 && seg.startsWith('0')) {
      return false;
    }
    const num = Number.parseInt(seg, 10);
    if (num < 0 || num > 255) {
      return false;
    }
  }
  return true;
}

function isValidNumber(numStr: string) {
  // 检查是否是纯数字
  if (!/^\d+$/.test(numStr)) {
    return false;
  }
  // 检查前导零（如不允许"05"这样的形式，但允许"0"）
  if (numStr.length > 1 && numStr.startsWith('0')) {
    return false;
  }
  const num = Number.parseInt(numStr, 10);
  return num >= 0 && num <= 32;
}

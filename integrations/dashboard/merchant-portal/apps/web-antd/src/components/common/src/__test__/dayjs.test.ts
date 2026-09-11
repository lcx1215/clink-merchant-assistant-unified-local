/* eslint-disable unicorn/prefer-module */
/* eslint-disable n/no-path-concat */
import fs from 'node:fs/promises';

import dayjs from 'dayjs';
import customParseFormat from 'dayjs/plugin/customParseFormat';
import timezone from 'dayjs/plugin/timezone';
import utc from 'dayjs/plugin/utc';
import { describe, expect, it } from 'vitest';

dayjs.extend(utc);
dayjs.extend(customParseFormat);
dayjs.extend(timezone);

const date = dayjs.utc('2020-12-12 00:00:00');

describe('dayjs时区测试', () => {
  it('时区解析 Etc/GMT+12', () => {
    // +12实际为-12
    const withTimezone = dayjs.tz(date, 'Etc/GMT+12');
    const str = withTimezone.format('YYYY-MM-DD HH:mm:ss');
    expect(str).toBe('2020-12-11 12:00:00');
  });

  it('时区解析 错误时区抛异常', () => {
    // 错误时区会抛出异常
    expect(() => dayjs.tz(date, 'wrong timezone')).toThrowError();
  });

  it('测试全部后台时区', async () => {
    // 从后台接口获取的全部的时区列表
    const content = await fs.readFile(`${__dirname}/timezone.json`, 'utf8');
    const jsonArray: string[] = JSON.parse(content);

    for (const tz of jsonArray) {
      expect(dayjs.tz(date, tz).isValid()).toBe(true);
    }
  });
});

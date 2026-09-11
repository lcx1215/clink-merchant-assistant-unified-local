import type {
  HomeBalanceData,
  HomeResponse,
  OverviewInfo,
  TodayData,
} from './model';

import { requestClient } from '#/api/request';

/**
 * 获取今日和指定日期的支付单总计和支付金额总计数据，默认为今日和昨日，数据颗粒度为小时
 * @param timestamp 时间戳
 * @returns data
 */
export function homeMerchantDataToday(timestamp?: number) {
  return requestClient.get<
    HomeResponse<Record<string, Record<string, TodayData>>>
  >('/platform/merchant/data/today', {
    params: { dataDateTimestamp: timestamp },
  });
}

export type OverviewType = 'day' | 'hour';

export function homeMerchantOverview<T extends OverviewType>(
  type: T,
  start?: number,
  end?: number,
) {
  type ReturnT = T extends 'day'
    ? HomeResponse<{ [key: string]: OverviewInfo }>
    : HomeResponse<{ [key: string]: { [key: string]: OverviewInfo } }>;

  return requestClient.get<ReturnT>(
    `/platform/merchant/data/overview/${type}`,
    {
      params: {
        startTimeStamp: start,
        endTimeStamp: end,
      },
    },
  );
}

/**
 *
 * @returns 获取商户币种符号
 */
export function getMerchantSymbol() {
  return requestClient.get<string>('/platform/merchant/data/currency/symbol');
}

/**
 * 获取商户余额
 * @returns data
 */
export function getMerchantBalance() {
  return requestClient.get<HomeBalanceData[]>(
    '/platform/merchant/data/balance',
  );
}

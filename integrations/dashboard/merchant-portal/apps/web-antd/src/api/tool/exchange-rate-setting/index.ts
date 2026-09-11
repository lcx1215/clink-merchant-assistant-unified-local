import type { ExchangeRateSetting } from './model';

import type { PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

export function exchangeRateSettingList(params?: PageQuery) {
  return requestClient.get<PageResult<ExchangeRateSetting>>(
    '/exchange-rate/config/list',
    {
      params,
    },
  );
}

export function exchangeRateSettingAdd(data: any) {
  return requestClient.post('/exchange-rate/config/add', data);
}

/**
 * 把汇率配置从启用状态设置成禁用状态，不支持改回来
 * @param exchangeRateConfigId id
 * @returns void
 */
export function disableRateConfig(exchangeRateConfigId: string) {
  return requestClient.get<true>('/exchange-rate/config/disableRateConfig', {
    params: { exchangeRateConfigId },
  });
}

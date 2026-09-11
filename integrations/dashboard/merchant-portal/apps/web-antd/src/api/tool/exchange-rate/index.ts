import type { ExchangeRate, FeeExchangeRate } from './model';

import type { PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

export function exchangeRateList(params?: PageQuery) {
  return requestClient.get<PageResult<ExchangeRate>>(
    '/exchange-rate/exchangeRate/list',
    { params },
  );
}

export function exchangeRateAdd(data: any) {
  return requestClient.postWithMsg<void>(
    '/exchange-rate/exchangeRate/insertManual',
    data,
  );
}

/**
 * 给f费率用的
 * @param merchantId merchantId
 * @returns returns
 */
export function feeExchangeRateInfo(merchantId: string) {
  return requestClient.get<FeeExchangeRate[]>(
    `exchange-rate/config/queryByMerchantId?ownerId=${merchantId}`,
  );
}

export function feeExchangeRateUpdate(data: any) {
  return requestClient.post<void>('exchange-rate/config/addList', data);
}

import type { GenericAbortSignal } from '@vben/request';

import type { PriceConfigResp, Product, ProductOption } from './model';
import type { Price } from './price';

import type { ID, PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

export function productList(params?: PageQuery) {
  return requestClient.get<PageResult<Product>>('/platform/product/list', {
    params,
  });
}

export function productOptionList() {
  return requestClient.get<PageResult<ProductOption>>(
    '/platform/product/option/list',
  );
}

export function archiveProduct(data: any) {
  return requestClient.putWithMsg<void>('/platform/product', data);
}

export function productAdd(data: any) {
  return requestClient.post<void>('/platform/product', data);
}

export function productUpdate(data: any) {
  return requestClient.put<void>('/platform/product', data);
}

export function productInfo(id: ID) {
  return requestClient.get<Product>(`/platform/product/${id}`);
}

export function productDelete(id: ID) {
  return requestClient.delete<void>(`/platform/product/${id}`);
}

// price
export function priceAdd(data: any) {
  return requestClient.postWithMsg<Price>('/platform/price', data);
}

export function priceUpdate(data: any) {
  return requestClient.putWithMsg<Price>('/platform/price', data);
}

export function priceInfo(id: ID) {
  return requestClient.get<Price>(`/platform/price/${id}`);
}

/**
 * 获取产品价格配置
 * @returns string
 */
export function priceConfig(options?: { signal?: GenericAbortSignal }) {
  const { signal } = options ?? {};
  return requestClient.post<PriceConfigResp>(
    '/platform/price/priceConfig',
    {},
    { signal },
  );
}

/**
 * 删除价格
 * @param priceId 价格ID
 * @returns 价格ID
 */
export function priceDelete(priceId: string) {
  return requestClient.deleteWithMsg<void>(`/platform/price/${priceId}`);
}

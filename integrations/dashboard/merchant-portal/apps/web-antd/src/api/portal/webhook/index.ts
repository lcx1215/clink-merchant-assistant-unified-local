import type { Webhook } from './model';

import type { IDS, PageQuery, PageResult } from '#/api/common';

import { requestClient } from '#/api/request';

/**
 * 新增Webhook 签名密钥
 * @param data data
 * @returns void
x */
export function webhookAdd(data: any) {
  return requestClient.postWithMsg<void>('/platform/webhook', data);
}

/**
 * 修改Webhook 签名密钥
 * @param data data
 * @returns void
 */
export function webhookUpdate(data: any) {
  return requestClient.putWithMsg<void>('/platform/webhook', data);
}

export function webhookChangeStatus(webhookKeyId: string, status: string) {
  return requestClient.putWithMsg<void>('/platform/webhook/updateStatus', {
    webhookKeyId,
    status,
  });
}

/**
 * 获取Webhook 签名密钥详细信息
 * @param webhookKeyId id
 * @returns void
 */
export function webhookInfo(webhookKeyId: string) {
  return requestClient.get<Webhook>(`/platform/webhook/${webhookKeyId}`);
}

/**
 * 查询Webhook 签名密钥列表
 * @param merchantId 商户ID
 * @param params 参数
 * @returns list
 */
export function webhookList(merchantId: string, params?: PageQuery) {
  return requestClient.get<PageResult<Webhook>>('/platform/webhook/list', {
    params: {
      ...params,
      merchantId,
    },
  });
}

/**
 * 删除Webhook 签名密钥
 * @param webhookKeyIds ids
 * @returns void
 */
export function webhookDelete(webhookKeyIds: IDS) {
  return requestClient.deleteWithMsg<void>(
    `/platform/webhook/${webhookKeyIds}`,
  );
}

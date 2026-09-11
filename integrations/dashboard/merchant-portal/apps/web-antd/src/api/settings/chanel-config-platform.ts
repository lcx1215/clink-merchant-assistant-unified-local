/**
 * 给平台设置下 渠道管理使用
 */

import type { GenericAbortSignal } from '@vben/request';

import type { IDS, PageQuery } from '#/api/common';

import { requestClient } from '#/api/request';

export interface MerchantChannelCoinfig {
  channelConfigId: string;
  merchantId: string;
  channelSid: string;
  channelCode: string;
  channelApiKey: string;
  channel: string;
  channelMerchantId: string;
  channelEndpointUrl: string;
  webhookSignatureKey: string;
  generateWebhookUrl: string;
  retryWithClink: number;
  attributionType?: number;
  channelAlias: string;
  publishableKey: string;
  supportsConnectAccount: boolean;
  status: string;
  liveUrlPrefix: string;
  clientId: string;
  /**
   * 支付方式范围
   */
  paymentMethodScopeMap: {
    /**
     * 限制范围
     * null 表示不限制
     * 数组表示限制范围
     */
    [paymentMethod: string]: {
      countryRange: null | string[];
      currencyRange: null | string[];
      subscriptionSupported?: boolean;
    };
  };
}

/**
 * 获取渠道配置列表
 * @param params params
 * @returns list
 */
export function chanelConfigListForPlatform(params?: PageQuery) {
  return requestClient.get<MerchantChannelCoinfig[]>(
    '/platform/system/channel_config/list',
    { params },
  );
}

/**
 * 获取渠道配置
 * @param channelConfigId channelConfigId
 * @returns data
 */
export function chanelConfigInfo(channelConfigId: string) {
  return requestClient.get<MerchantChannelCoinfig>(
    `/platform/system/channel_config/info/${channelConfigId}`,
  );
}

/**
 * 新增
 * @param data data
 * @returns void
 */
export function chanelConfigAdd(data: any) {
  return requestClient.postWithMsg<void>(
    '/platform/system/channel_config',
    data,
  );
}

/**
 * 编辑
 * @param data data
 * @returns void
 */
export function chanelConfigUpdate(data: any) {
  return requestClient.putWithMsg<void>(
    '/platform/system/channel_config',
    data,
  );
}

/**
 * 删除
 * @param ids ids
 * @returns void
 */
export function chanelConfigDelete(ids: IDS) {
  return requestClient.deleteWithMsg<void>(
    `/platform/system/channel_config/${ids}`,
  );
}

/**
 * 自动生成Webhook回调地址
 * @param data data
 * @param data.channelAlias channelAlias
 * @param data.channelCode channelId
 * @param data.channelMerchantId channelType
 * @returns endPoint
 */
export function autoGenerateWebhookEndpoint(
  data: {
    channelAlias?: string;
    channelCode: string;
    channelMerchantId: string;
  },
  options?: { signal?: GenericAbortSignal },
) {
  const { signal } = options ?? {};
  return requestClient.post<{
    channelAlias: string;
    generateWebhookUrl: string;
  }>(`/platform/system/channel_config/generate`, data, {
    signal,
  });
}

/**
 * 根据渠道 code 获取对应的表单字段
 * @param channelCode code
 * @returns data
 */
export function getChannelFormFieldByCodePlatform(
  channelCode: string,
  options?: { signal?: GenericAbortSignal },
) {
  return requestClient.get<{ allowedFields: string[]; channelCode: string }>(
    `/platform/system/channel_config/form-fields`,
    {
      params: { channelCode },
      signal: options?.signal,
    },
  );
}

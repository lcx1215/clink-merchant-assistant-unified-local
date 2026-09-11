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
export function chanelConfigList(params?: PageQuery & { merchantId?: string }) {
  return requestClient.get<MerchantChannelCoinfig[]>(
    '/platform/channel_config/list',
    { params },
  );
}

/**
 * 获取 visual 路由可选择的渠道列表。
 *
 * 普通渠道配置表只展示商户自有渠道；smart retry 开启后，画布还需要展示可参与重试的平台渠道。
 */
export function chanelConfigRoutingList(
  params?: PageQuery & { merchantId?: string },
) {
  return requestClient.get<MerchantChannelCoinfig[]>(
    '/platform/channel_config/routing/list',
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
    `/platform/channel_config/info/${channelConfigId}`,
  );
}

/**
 * 新增
 * @param data data
 * @returns void
 */
export function chanelConfigAdd(data: any) {
  return requestClient.postWithMsg<void>('/platform/channel_config', data);
}

/**
 * 编辑
 * @param data data
 * @returns void
 */
export function chanelConfigUpdate(data: any) {
  return requestClient.putWithMsg<void>('/platform/channel_config', data);
}

/**
 * 删除
 * @param ids ids
 * @returns void
 */
export function chanelConfigDelete(ids: IDS) {
  return requestClient.deleteWithMsg<void>(`/platform/channel_config/${ids}`);
}

/**
 * 自动生成Webhook回调地址
 * @param data data
 * @param data.channelCode channelId
 * @param data.channelMerchantId channelType
 * @returns endPoint
 */
export function autoGenerateWebhookEndpoint(
  data: {
    channelCode: string;
    channelMerchantId: string;
  },
  options?: { signal?: GenericAbortSignal },
) {
  const { signal } = options ?? {};
  return requestClient.post<{
    channelAlias: string;
    generateWebhookUrl: string;
  }>(`/platform/channel_config/generate`, data, {
    signal,
  });
}

/**
 * 根据渠道 code 获取对应的表单字段
 * @param channelCode code
 * @returns data
 */
export function getChannelFormFieldByCodeMerchant(
  channelCode: string,
  options?: { signal?: GenericAbortSignal },
) {
  return requestClient.get<{ allowedFields: string[]; channelCode: string }>(
    `/platform/channel_config/form-fields`,
    {
      params: { channelCode },
      signal: options?.signal,
    },
  );
}

import type { RuleObject } from 'ant-design-vue/es/form';

import { ref } from 'vue';

import { $t } from '#/locales';

export interface ChannelConfigForm {
  channelConfigId?: number | string;
  channelCode?: string;
  channelApiKey?: string;
  channelMerchantId?: string;
  channelEndpointUrl?: string;
  webhookSignatureKey?: string;
  generateWebhookUrl?: string;
  channelAlias?: string;
  publishableKey?: string;
  supportsConnectAccount?: boolean;
  // retryWithClink?: number;
  status?: string;
  // 新加的
  liveUrlPrefix?: string;
  clientId?: string;
}

type AntdFormRules<T> = Partial<Record<keyof T, RuleObject[]>> & {
  [key: string]: RuleObject[];
};
/**
 * 表单校验规则
 */
export const formRules = ref<AntdFormRules<ChannelConfigForm>>({
  channelCode: [
    {
      required: true,
      message: $t('ui.formRules.selectRequired', [
        $t('settings.merchant.setting.linked.connectTo'),
      ]),
    },
  ],
  channelApiKey: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.apiKey'),
      ]),
    },
  ],
  channelMerchantId: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.channelMerchantId'),
      ]),
    },
  ],
  channelAlias: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.channelAlias'),
      ]),
    },
  ],
  publishableKey: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.publishableKey'),
      ]),
    },
  ],
  channelEndpointUrl: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.channelEndpointUrl'),
      ]),
    },
  ],
  webhookSignatureKey: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.webhookSignatureKey'),
      ]),
    },
  ],
  liveUrlPrefix: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.liveUrlPrefix'),
      ]),
    },
  ],
  clientId: [
    {
      required: true,
      message: $t('ui.formRules.required', [
        $t('settings.merchant.setting.linked.clientId'),
      ]),
    },
  ],
});

const labelForMerchantId = {
  airwallex: () =>
    $t('settings.merchant.setting.linked.merchantIdLabel.airwallex'),
  checkout: () =>
    $t('settings.merchant.setting.linked.merchantIdLabel.checkout'),
  adyen: () => $t('settings.merchant.setting.linked.merchantIdLabel.adyen'),
  paypal: () =>
    $t('settings.merchant.setting.linked.merchantIdLabel.airwallex'),
};

export function getMerchantLabelByChannelCode(channelCode?: string) {
  return (
    labelForMerchantId[channelCode as keyof typeof labelForMerchantId]?.() ||
    $t('settings.merchant.setting.linked.channelMerchantId')
  );
}

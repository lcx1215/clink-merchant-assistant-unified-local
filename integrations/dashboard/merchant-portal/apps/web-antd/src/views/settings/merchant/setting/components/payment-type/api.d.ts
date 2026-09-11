export interface ConfigContent {
  regions: string[];
  currencies: string[];
  channelCode: string;
  subscriptionSupported: boolean;
}

export interface PaymentMethodConfig {
  paymentMethodConfigId: string;
  paymentMethodCode: string;
  isEnabled: boolean;
  configContent: ConfigContent;
  channelConfigId?: any;
}

export interface PaymentMethodConfigResponse {
  retryWithClink: boolean;
  retryWithClinkEditable?: boolean;
  clinkChannelAvailable?: boolean;
  clinkUnavailableReason?: string;
  merchantChannelEditable?: boolean;
  recommendWithClink: boolean;
  paymentMethodConfigs: PaymentMethodConfig[];
  /**
   * 是否允许编辑 推荐/retry
   */
  allowEditClinkTag: boolean;
}

export interface PaymentTypeStatus {
  paymentMethodConfigId: string;
  isEnabled: boolean;
}

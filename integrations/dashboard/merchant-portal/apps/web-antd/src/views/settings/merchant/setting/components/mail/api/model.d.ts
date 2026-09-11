export interface ScenarioMailSetting {
  payFailedFlag: boolean;
  paySuccessReceiptFlag: boolean;
  piExpireFlag: boolean;
  subPeriodEndFlag: boolean;
  subRenewFlag: boolean;
  overdueInvoiceFlag: boolean;
  refundSuccessFlag: boolean;
  subCancelFlag: boolean;
}

export interface MerchantScenarioMailSetting {
  paySuccessNotifyFlag: boolean;
  disputeNotifyFlag: boolean;
}

export interface CustomizationConfigVo {
  logoOssId: null | string;
  logoUrl: string;
  accentColor: string;
  contactMerchantEmail: string;
}

export interface MailNotificationConfig {
  mailNotificationConfigId: string;
  /**
   * 全局开关
   */
  globalSwitch: boolean;
  scenarioMailSettings: ScenarioMailSetting;
  merchantGlobalSwitch: boolean;
  merchantScenarioMailSettings: MerchantScenarioMailSetting;
  customizationConfigVo: CustomizationConfigVo;
  extConfig: string;
}

import { requestClient } from '#/api/request';

export interface ThemeConfig {
  /** 主题色 */
  primaryColor: string;
  /** 全局圆角 */
  globalBorderRadius: number;
  /** 支付卡片圆角 */
  cardBorderRadius: number;
  /** 是否隐藏底部 不需要关注 nacos配置 */
  hidePowerBy: boolean;
  /** 是否为默认配置 不是的话可以调用重置接口(点击重置按钮) */
  isDefaultConfig: boolean;
  /** 一级文本色 */
  textColor: string;
  /** 页面背景色 */
  pageBackground: string;
  /** 是否使用自定义按钮样式 */
  useCustomButtonStyle: boolean;
  /** 按钮背景色 */
  buttonBackground: null | string;
  /** 按钮文本色 */
  buttonTextColor: null | string;
}

export function getMerchantThemeConfig() {
  return requestClient.get<ThemeConfig>(
    '/platform/merchant/session-theme-config',
  );
}

export function updateMerchantThemeConfig(
  data: Omit<ThemeConfig, 'hidePowerBy' | 'isDefaultConfig'>,
) {
  return requestClient.putWithMsg<ThemeConfig>(
    '/platform/merchant/session-theme-config',
    data,
  );
}

export function resetMerchantThemeConfig() {
  return requestClient.putWithMsg<ThemeConfig>(
    '/platform/merchant/session-theme-config/reset',
  );
}

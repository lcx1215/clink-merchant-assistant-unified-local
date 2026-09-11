import type { MailNotificationConfig } from './model';

import { requestClient } from '#/api/request';

/**
 * 获取邮件通知配置
 * @returns void
 */
export function getMerchantMailNotificationConfig() {
  return requestClient.get<MailNotificationConfig>(
    '/platform/mail_notification/info',
  );
}

/**
 * 更新邮件通知
 * @param data data
 * @returns void
 */
export function updateMailNotificationConfig(data: any) {
  return requestClient.putWithMsg<void>(
    '/platform/mail_notification/update/scenarioMailSettings',
    data,
  );
}

/**
 * 更新商户邮件通知
 * @param data data
 * @returns void
 */
export function updateMerchantMailNotificationConfig(data: any) {
  return requestClient.put<boolean>(
    '/platform/mail_notification/update/merchantScenarioMailSettings',
    data,
  );
}

/**
 * 更新logo/主题色相关设置
 * @param data data
 * @returns void
 */
export function updateMailCustomizationConfig(data: any) {
  return requestClient.put<void>(
    '/platform/mail_notification/update/customizationConfig',
    data,
  );
}

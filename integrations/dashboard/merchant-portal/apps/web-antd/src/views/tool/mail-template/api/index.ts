import { requestClient } from '#/api/request';

/**
 * 获取测试邮件模板需要替换的参数
 *
 * @param templateName 模板名称
 * @returns 字段list
 */
export function getMailTemplateRequiredParams(templateName: string) {
  return requestClient.get<string[]>('/resource/email/getEmailParams', {
    params: { templateName },
  });
}

export function sendTestEmail(data: {
  email: string;
  /**
   * json字符串 {key(上面接口过去): v(输入的值)}
   */
  templateData: string;
  templateName: string;
}) {
  return requestClient.postWithMsg('/resource/email/testSendEmail', data);
}

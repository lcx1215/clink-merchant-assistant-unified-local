import { requestClient } from '#/api/request';

export function emailTemplateList() {
  return requestClient.get('/resource/aws-email/list');
}

export function emailTemplateInfo(templateName: string) {
  return requestClient.get(`/resource/aws-email/${templateName}`);
}

export function emailTemplateAdd(data: any) {
  return requestClient.postWithMsg('/resource/aws-email', data);
}

export function emailTemplateUpdate(data: any) {
  return requestClient.putWithMsg('/resource/aws-email', data);
}

export function emailTemplateDelete(templateName: string) {
  return requestClient.deleteWithMsg(`/resource/aws-email/${templateName}`);
}

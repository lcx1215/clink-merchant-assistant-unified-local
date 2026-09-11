export interface Webhook {
  webhookKeyId: string;
  merchantId: string;
  eventType: string;
  signKey: string;
  endpoint: string;
  status: string;
  createTime: string;
  remark: string;
  updateTime: any;
}

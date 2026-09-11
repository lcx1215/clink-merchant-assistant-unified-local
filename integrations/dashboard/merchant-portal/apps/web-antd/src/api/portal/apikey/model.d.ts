export interface StandardKey {
  apikeyId: string;
  keyType: string;
  keyValue: string;
  permissions: string;
  effectiveTime: null | string;
  expiryTime: null | string;
  status: string;
  recentUsageTime: null | string;
  viewFlag: string;
  ipWhitelist: null | string;
  createTime: string;
  updateTime: null | string;
}

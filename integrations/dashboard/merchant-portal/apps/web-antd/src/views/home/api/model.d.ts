export interface OverviewInfo {
  tenantId: string;
  merchantId: string;
  successfulPayments: number;
  failedPayments: number;
  refunds: number;
  authorizationRate: number;
  newCustomers: number;
  activeSubscriptionCount: number;
  metadataDate: string;
  metadataDatetime: string;
  paymentAmount: number;
}

export interface TodayData {
  // tenantId: string;
  // merchantId: string;
  payments: number;
  paymentAmount: number;
  netAmount: number;
  metadataDate: string;
  // metadataDatetime: string;
}

export interface HomeResponse<T = any> {
  dataMap: T;
  /**
   * 确定当天日期  而非从本地系统时区获取 YYYY-MM-DD格式
   * 用于utc时间产生的异常情况
   */
  today: string;
}

export interface HomeBalanceData {
  balanceType: string;
  currency: string;
  currentUsedBalance: number;
}

export {};

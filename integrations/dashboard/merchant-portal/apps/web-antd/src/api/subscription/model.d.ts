export interface IInvoicingVoList {
  createBy: string;
  createTime: string;
  updateBy: any;
  updateTime: any;
  subscriptionId: string;
  orderId: string;
  customerId: string;
  merchantId: string;
  extra: any;
  extraObject: any;
  status: number;
  remark: any;
  invoicingId: string;
  channelPaymentResponse: any;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  email: string;
  details: string;
  originalAmount: string;
  originalCurrency: string;
}

export interface IBillingAddressJson {
  city: any;
  country: string;
  line1: string;
  line2: string;
  postalCode: any;
  status: any;
}

export interface ICustomerInfoVo {
  customerId: string;
  defaultPiId: any;
  name: string;
  cardLastFour: any;
  cardScheme: any;
  email: string;
  locale: string;
  billingAddressJson: IBillingAddressJson;
  taxInfo: any;
  createTime: string;
}

export interface IRemoteProductVo {
  productId: string;
  isActive: string;
  name: string;
  description: string;
  defaultPrice: string;
  image: string;
}

export interface IRemotePriceSnapshotVo {
  snapshotId: string;
  priceId: string;
  merchantId: any;
  productId: string;
  currency: string;
  unitAmount: string;
  priceType: string;
  recurringDetails: string;
  quantity: number;
  currentPrice: string;
}

export interface SubscriptionInfo {
  cardScheme: string;
  createBy: string;
  createTime: string;
  updateBy: any;
  updateTime: any;
  tenantId: string;
  subscriptionId: string;
  customerId: string;
  merchantId: string;
  merchantSubscriptionId: string;
  productId: string;
  priceId: string;
  priceSnapshotId: string;
  paymentMethodType: string;
  paymentInstrumentId: string;
  recurring: string;
  trialStart: any;
  trialEnd: any;
  currentPeriodStart: any;
  currentPeriodEnd: any;
  cancelAtPeriodEnd: any;
  extra: any;
  status: number;
  remark: any;
  channelPaymentResponse: any;
  invoicingId: string;
  invoicingVoList: IInvoicingVoList[];
  customerInfoVo: ICustomerInfoVo;
  remoteProductVo: IRemoteProductVo;
  billing: string;
  averageMonthAmount: any;
  averageYearAmount: any;
  remotePriceSnapshotVo: IRemotePriceSnapshotVo;
  merchantName: string;
  cardLastFour: string;
  cardType: string;
  /**
   * 取消原因的字典
   */
  cancelReasonCode?: number;
  cancelReasonDesc?: string;
  mirroring: boolean;
  extraObject?: any;
}

export interface TestClockInfo {
  name: string;
  clockId: string;
  subscriptionId: string;
  frozenTime: number | string;
  lastAdvancedTo?: number | string;
  status: string;
  livemode?: boolean;
  metadata?: string;
  eventCount?: number;
  createTime?: number | string;
  updateTime?: number | string;
}

export interface TestClockTask {
  taskId: string;
  clockId: string;
  subscriptionId: string;
  fromTime: number | string;
  toTime: number | string;
  status: string;
  lastEventId?: string;
  lastEventTime?: number | string;
  summary?: string;
  errorMessage?: string;
  createTime?: number | string;
  updateTime?: number | string;
}

export interface TestClockEvent {
  eventId: string;
  taskId?: string;
  clockId: string;
  subscriptionId: string;
  aggregateType: string;
  aggregateId: string;
  eventType: string;
  scheduledAt: number | string;
  executedAt?: number | string;
  status: string;
  attemptCount: number;
  idempotencyKey?: string;
  payload?: string;
  result?: string;
  errorMessage?: string;
  createTime?: number | string;
  updateTime?: number | string;
}

export interface IInvoicingVoList {
  invoicingId: string;
  originalAmount: string;
  status: number;
  createTime: string;
  invoicingCycleDetails: string;
}

export interface UserSubscriptionInfo {
  subscriptionId: string;
  status: number;
  productName: string;
  billingCycle: string;
  nextInvoicing: string;
  unitAmount: string;
  invoicingVoList: IInvoicingVoList[];
}

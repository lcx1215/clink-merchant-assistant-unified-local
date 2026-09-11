export {};

export interface IGenerateObj {
  code: number;
  msg: string;
  data: IData;
}

export interface IBillingAddressJson {
  city: any;
  country: string;
  line1: any;
  line2: any;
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
  // pix额外参数
  cpfName?: string;
  cpfNumber?: string;
}

export interface IRemoteProductVo {
  productId: string;
  isActive: string;
  name: string;
  description: string;
  defaultPrice: string;
  image: string;
  imageUrl: any;
}

export interface IRemoteMerchantVo {
  merchantId: string;
  merchantName: string;
  logo: any;
  timezone: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  countryCode: string;
  remark: any;
}

export interface IChannelInfoVo {
  status: string;
  authorizationCode: string;
  thirdDomainSecure: string;
  cvv: string;
  avs: string;
}

export interface IPaymentTimeLineVoList {
  type: string;
  date: string;
  auditType: string;
}

export interface IBillingAddressJson {
  city: string;
  country: string;
  line1: string;
  line2: string;
  region: string;
  postalCode: string;
  status: any;
}

export interface IPaymentInstrumentInfoWebVo {
  paymentInstrumentId: string;
  paymentInstrumentType: string;
  cardLastFour: string;
  cardholderName: string;
  expiryYear: string;
  expiryMonth: string;
  billingAddressJson: IBillingAddressJson;
  cardType: string;
  issuerRegion: string;
  issuerBank: string;
  cardScheme: string;
  extInfo: any;
  createdTime: any;
}

export interface IPaymentMethodVoList {
  paymentMethodType: string;
  paymentInstrumentInfoWebVo: IPaymentInstrumentInfoWebVo;
  paymentAmount: string;
  // 虚拟币会返回这个
  cryptoInfoWebVo?: CryptoInfoWebVo;
  // pix会返回这个
  pixInfoWebVo?: {
    cpfNumber: string;
    name: string;
  };
}

export interface ThreeDSCheckResult {
  threeDSCheckResult: 'NOT_TRIGGERED' | string;
  threeDSVersion?: string;
  isFrictionless?: string;
  eci?: string;
}

export interface IProcessingDetails {
  cvvCheckResult?: string;
  threeDSCheckResult: null | ThreeDSCheckResult;
  avsCheckResult?: string;
  authorizationCode?: string;
  failureCode?: string;
  failureReason?: string;
  /** 渠道返回的原始错误码（半托管场景透传） */
  originalFailureCode?: string;
  /** 渠道返回的原始错误信息（半托管场景透传） */
  originalFailureReason?: string;

  channelAlias?: string;
  processedBy?: string;
  descriptor?: string;
  /** 归属类型：0 全托，1 半托 */
  attributionType?: 0 | 1;
  /** PED ID（半托管透传，Payment Execution Detail ID） */
  paymentExecutionDetailId?: string;
  /** 渠道交易 ID（半托管透传，渠道侧交易ID） */
  channelTransactionId?: string;
}

/** 渠道执行明细(orderExtra.paymentExecutionDetailInfoList 的元素) */
export interface IPaymentExecutionDetailInfo {
  paymentExecutionDetailId?: string;
  channelTransactionId?: string;
  /** 渠道编码,如 stripe */
  channelCode?: string;
  channelConfigId?: string;
  /** 渠道账户别名 */
  channelAlias?: string;
  routingStrategyId?: string;
  routingStrategyName?: string;
  /** 归属类型：0 全托，1 半托 */
  attributionType?: 0 | 1;
  status?: number;
  /** 是否触发 3DS：1 是 / 0 否 */
  flag3DS?: number;
  descriptor?: string;
  cardScheme?: string;
  cardLastFour?: string;
  issuerRegion?: string;
  riskLevel?: string;
  originalFailureCode?: string;
  originalFailureMessage?: string;
}

/** 订单扩展信息(后端 extra 反序列化得到) */
export interface OrderExtra {
  paymentExecutionDetailInfoList?: IPaymentExecutionDetailInfo[];
}

export interface OrderInfo {
  paymentAmount: number;
  createBy: any;
  createTime: string;
  updateBy: any;
  updateTime: any;
  tenantId: string;
  orderId: string;
  merchantOrderId: any;
  invoicingId: string;
  customerId: string;
  merchantId: string;
  productId: string;
  priceId: string;
  priceSnapshotId: string;
  paymentTransactionId: string;
  paymentMethodType: string;
  paymentInstrumentId: string;
  originalAmount: number;
  paymentAmount: string;
  couponAmount: any;
  customerPointsAmount: any;
  cashAmount: number;
  originalCurrency: string;
  paymentCurrency: string;
  couponId: any;
  currencyRateId: any;
  customerPointsId: any;
  extra: any;
  status: number;
  remark: any;
  customerInfoVo: ICustomerInfoVo;
  remoteProductVo: IRemoteProductVo;
  remoteMerchantVo: IRemoteMerchantVo;
  channelInfoVo: IChannelInfoVo;
  paymentTimeLineVoList: IPaymentTimeLineVoList[];
  paymentMethodVoList: IPaymentMethodVoList[];
  processingDetails: IProcessingDetails[];
  priceDataList: PriceDataList[];
  sessionId: string;
  /**
   * 账单信息 订阅才有
   */
  remoteInvoiceVo: null | RemoteInvoiceVo;
  remoteSubscriptionVo: null | RemoteSubscriptionVo;
  couponTerms: null | string;
  /**
   * 税相关信息
   */
  taxAmount: number;
  taxName: string;
  taxRate: number;
  /** 是否为拒付 */
  disputed: boolean;
  /** 命中的路由策略ID */
  routingStrategyId?: string;
  /** 命中的路由策略名称 */
  routingStrategyName?: string;
  /** 交易模式：一次性 / 订阅 */
  priceType?: 'ONETIME' | 'SUBSCRIPTION' | string;
  /** 交易模式：true=一次性,false=订阅 */
  oneTimeOrder?: boolean;
  /** IP 国家 ISO α-2 */
  ipCountry?: string;
  /** 发卡国家 ISO α-2 */
  issuerRegion?: string;
  /** 渠道账户别名 */
  channelAlias?: string;
  /** 渠道编码 */
  channelCode?: string;
  /** 归属类型：0 全托，1 半托 */
  attributionType?: 0 | 1;
  /** PED ID（半托管透传，Payment Execution Detail ID） */
  paymentExecutionDetailId?: string;
  /** 渠道交易 ID（半托管透传，渠道侧交易ID） */
  channelTransactionId?: string;
  /** 是否触发 3DS */
  flag3DS?: boolean;
  /** 是否为重试交易 */
  isRetry?: boolean;
  /** 订单扩展信息(含各渠道执行明细 paymentExecutionDetailInfoList) */
  orderExtra?: OrderExtra;
  /** 表格行唯一 key,前端拼接 orderId + paymentExecutionDetailId 生成,非后端字段 */
  rowKey?: string;
}

export interface Price {
  productId: string;
  productName: string;
  priceId: string;
  priceSnapshotId: string;
  unitAmount: number;
  quantity: number;
  recurring: string;
}

export interface InvoiceItem {
  invoiceItemId: string;
  amount: number;
  currency: string;
  description: string;
  periodStart: number;
  periodEnd: number;
  proration?: any;
  price: Price;
}

export interface ExtraObject {
  sessionId: string;
  zeroPaymentFlag: string;
  invoiceSource: string;
  billing: string;
  paymentCurrency: string;
  quantity: number;
  invoiceItems: InvoiceItem[];
  scene: string;
}

export interface RemoteInvoiceVo {
  subscriptionId: string;
  orderId?: any;
  customerId: string;
  merchantId: string;
  extra: string;
  status: number;
  remark?: any;
  invoicingId: string;
  channelPaymentResponse?: any;
  currentPeriodStart: string;
  currentPeriodEnd: string;
  email?: any;
  details?: any;
  originalAmount: number;
  originalCurrency: string;
  paymentAmount: number;
  invoicingCycleDetails?: any;
  extraObject: ExtraObject;
  createTime: number;
}

export interface RemoteSubscriptionVo {
  subscriptionId: string;
  customerId: string;
  merchantId: string;
  merchantSubscriptionId?: any;
  productId: string;
  priceId: string;
  priceSnapshotId: string;
  paymentMethodType: string;
  paymentInstrumentId: string;
  recurring: string;
  trialStart: string;
  trialEnd: string;
  currentPeriodStart?: any;
  currentPeriodEnd?: any;
  cancelAtPeriodEnd?: any;
  extra: string;
  status: number;
  remark?: any;
  channelPaymentResponse?: any;
  invoicingId?: any;
  createTime: string;
  remoteProductVo?: any;
  billing: string;
  averageMonthAmount?: any;
  averageYearAmount?: any;
  remotePriceSnapshotVo?: any;
  merchantName?: any;
  cardLastFour?: any;
  cardType?: any;
  billingCycle?: any;
  nextInvoicing?: any;
  productName?: any;
  unitAmount?: any;
  cardScheme?: any;
  productPrice?: any;
  subscriptionPayAmount?: any;
  subscriptionPayCurrency?: any;
  recurringInvoiceItem?: any;
  upcomingInvoiceItem?: any;
  updateTime: string;
}

export interface PriceDataList {
  name: string;
  quantity: number;
  unitAmount: number;
  currency: string;
  imageUrl: string;
}

export interface CustomerOrderInfo {
  orderId: string;
  customerCashPrice: string;
  status: number;
  remark?: any;
  createTime: string;
}

export interface RefundResponse {
  refundOrderId: string;
  orderId: string;
  invoicingId?: any;
  customerId: string;
  merchantId: string;
  tenantId: string;
  refundMerchantOrderId?: any;
  paymentInstrumentId: string;
  refundAmount: number;
  refundCurrency: string;
  extra: string;
  status: number;
  remark?: any;
  refundSuccessTime?: any;
  channelRefundPaymentResponse?: any;
}

export interface RefundOrderInfo {
  refundOrderId: string;
  orderId: string;
  invoicingId: string;
  customerId: string;
  merchantId: string;
  tenantId: string;
  refundMerchantOrderId: string;
  paymentInstrumentId: string;
  refundAmount: number;
  refundCurrency: string;
  extra: string;
  status: number;
  remark: string;
  refundSuccessTime: string;
}

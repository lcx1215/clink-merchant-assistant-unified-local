import type { PageQuery } from '#/api/common';

/**
 * 月度账单状态（与后端对齐）：0=待扣款 2=已支付 3=扣款失败。
 * 注意后端无「处理中」态。
 */
export type BillingInvoiceStatus = 0 | 2 | 3;

/** 手动重试扣款结果 */
export interface BillingInvoiceRetryResult {
  invoiceNo: string;
  status: BillingInvoiceStatus;
  orderId: null | string;
  failReason: null | string;
}

/** 月度账单行 BillingManagementInvoiceVo */
export interface BillingInvoiceRow {
  id: number;
  invoiceNo: string;
  merchantId?: string;
  /** 周期开始，yyyy-MM-dd */
  billingPeriodStart: string;
  /** 周期结束，yyyy-MM-dd */
  billingPeriodEnd: string;
  /** 账单月份，yyyy-MM */
  billingMonth: string;
  amount: number;
  currency: string;
  status: BillingInvoiceStatus;
  /** 计划扣款日期，yyyy-MM-dd */
  chargeDate: string;
  /** 实际扣款时间 */
  paidAt?: null | string;
  /** 扣款卡 ID */
  paymentInstrumentId?: null | string;
  cardBrand: string;
  cardLast4: string;
  /** 关联订单号 */
  orderId?: null | string;
  /** 发票 PDF 的 OSS ID，下载走 ossDownload(invoicePdfOssId) */
  invoicePdfOssId?: null | string;
  /** 明细 CSV 的 OSS ID */
  detailCsvOssId?: null | string;
  /** 扣款重试次数 */
  retryCount?: number;
  /** 下次重试时间 */
  nextRetryTime?: null | string;
  /** 失败原因 */
  failReason?: null | string;
  createTime?: string;
}

export interface BillingInvoiceListParams extends PageQuery {
  /** 月份过滤 yyyy-MM，未选 = 全部 */
  billingMonth?: string;
  /** 账单状态 0/2/3，未选 = 全部 */
  status?: BillingInvoiceStatus;
}

/** 摘要区 BillingSummaryVo：取最近一期账单，无账单时各字段为 null */
export interface BillingSummary {
  /** 当期发票号 */
  currentInvoiceNo: null | string;
  /** 本期应扣金额 */
  amount: null | number;
  currency: null | string;
  /** 账单月份 yyyy-MM */
  billingMonth: null | string;
  /** 计划扣款日期 yyyy-MM-dd */
  chargeDate: null | string;
  cardBrand: null | string;
  cardLast4: null | string;
  status: BillingInvoiceStatus | null;
}

/* -------------------------------------------------------------------------
 * 扣款卡管理 /billingCard 相关类型，字段对齐后端 PIInfoWebVo / *Bo。
 * ---------------------------------------------------------------------- */

/** 账单地址（billingAddressJson），字段均可空 */
export interface BillingAddressJson {
  country?: string;
  /** 扣款卡详情接口兼容字段，编辑表单统一映射为 region */
  state?: string;
  region?: string;
  city?: string;
  line1?: string;
  line2?: string;
  postalCode?: string;
  status?: string;
}

/** 扣款卡 PIInfoWebVo（仅取前端用到的常用项） */
export interface BillingCard {
  paymentInstrumentId: string;
  paymentInstrumentType: string;
  cardLastFour: string;
  cardholderName?: string;
  expiryYear?: string;
  expiryMonth?: string;
  billingAddressJson?: BillingAddressJson | null;
  cardType?: string;
  issuerRegion?: string;
  issuerBank?: string;
  cardScheme?: string;
  customerId?: string;
  /** pending_activation / active */
  status?: string;
  isDefault: boolean;
  /** 禁用卡不在前端卡列表中展示 */
  disabled?: boolean;
  disabledReason?: string;
  createTime?: string;
}

/** 扣款卡详情 BillingCardInfoVo（敏感字段已由服务端解密） */
export interface BillingCardDetail {
  paymentInstrumentId: string;
  expiryYear?: string;
  expiryMonth?: string;
  issuerBank?: string;
  cardScheme?: string;
  cardLastFour?: string;
  billingAddressJson?: BillingAddressJson | null;
  cardholderName?: string;
}

/** 编辑卡账单地址入参 PaymentInstrumentUpdBo（id 走 path，customerId 走登录态） */
export interface BillingCardUpdParams {
  billingAddressJson?: BillingAddressJson;
}

/** 更新 billing info 入参 CustomerUpdBo（customerId 必填） */
export interface CustomerUpdParams {
  customerId: string;
  name?: string;
  locale?: string;
  billingAddressJson?: BillingAddressJson;
  taxInfo?: string;
  phoneNumber?: string;
  defaultPiId?: string;
  referenceCustomerId?: string;
  metadata?: Record<string, string>;
}

/** 添加卡入参 BillingCardAddBo。encryptedData / cvv 为 RSA 密文。 */
export interface BillingCardAddParams {
  encryptedData: string;
  paymentInstrumentType: string;
  billingAddressJson?: BillingAddressJson;
  cardholderName?: string;
  status?: string;
  keyName?: string;
  keyVersion?: string;
  cvv?: string;
}

/** 渠道 3DS 重定向动作，redirectUrl 存在即需 3DS 验证 */
export interface ChannelPaymentAction {
  /** 打开 3DS 页方式，GET 直接 src / POST 需表单提交 postData */
  method: 'GET' | 'POST';
  /** 3DS 提交所需参数（POST 方式用） */
  postData?: null | Record<string, string>;
  /** 3DS 银行验证页地址，为空则无需 3DS */
  redirectUrl?: null | string;
  type?: string;
}

/** 渠道绑卡响应（已脱敏），status 见执行单枚举，action 承载 3DS 重定向 */
export interface ChannelPaymentResponse {
  code?: string;
  status?: null | number;
  message?: string;
  action?: ChannelPaymentAction | null;
  paymentExecutionDetailId?: string;
  [key: string]: unknown;
}

/** 添加卡响应 BillingCardAddVo，paymentExecutionId 供前端轮询绑卡结果 */
export interface BillingCardAddVo {
  paymentInstrument: BillingCard;
  paymentExecutionId: string;
  channelPaymentResponse?: ChannelPaymentResponse;
}

/** 客户账单联系信息 BillingCardCustomerVo（邮箱/地址已 KMS 解密） */
export interface BillingCardCustomerVo {
  customerId: string;
  name?: string;
  email?: string;
  phoneNumber?: string;
  billingAddressJson?: BillingAddressJson | null;
}

/** 绑卡结果刷新 BillingCardRefreshVo，执行单不存在时字段为 null */
export interface BillingCardRefreshVo {
  paymentExecutionId: null | string;
  status: null | number;
}

/** 加密公钥 RSAInfoResponseVo */
export interface RSAInfoResponseVo {
  keyName: string;
  keyVersion: string;
  publicKey: string;
}

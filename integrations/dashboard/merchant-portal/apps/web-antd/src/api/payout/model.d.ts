export interface BankOptions {
  merchantSettlementId: string;
  bankName?: any;
  countryCode: string;
  currency: string;
  accountLastFour: string;
  status: string;
  accountType: string;
  networkType?: string;
  accountName: string;
  accountNo: string;
}

export interface BankListData {
  networkType: string;
  accountName: string;
  accountType: string;
  status: string;
  createBy: string;
  createTime: string;
  updateBy?: any;
  updateTime?: any;
  merchantSettlementId: string;
  tenantId: string;
  merchantId: string;
  currency: string;
  accountLastFour: string;
  accountHolder: string;
  bankCode?: any;
  bankName?: any;
  branchCode?: any;
  branchName?: any;
  swiftBic?: any;
  iban?: any;
  routingNumber: string;
  countryCode: string;
  accountNo?: string;
  reviewFailMessage?: string;
}

export interface MerchantDetails {
  payoutId: string;
  merchantId: string;
  merchantName: string;
  payoutAmount: number;
  payoutFee: number;
  currency: string;
}

export interface MerchantPayoutInfo {
  createBy: string;
  createTime: string;
  updateBy?: any;
  updateTime?: any;
  payoutId: string;
  tenantId: string;
  merchantId: string;
  merchantName: string;
  payoutAmount: number;
  payoutFee: number;
  currency: string;
  accountNo: string;
  accountHolder: string;
  bankName?: any;
  channelOrderId?: any;
  payoutStatus: number;
  failMessage?: any;
  desc?: any;
  auditor?: any;
  auditTime?: any;
  payoutOperator?: any;
  payoutTime?: any;
  channelOrderId?: string;
  channelBank?: string;
  transferCurrency: string;
  transferWalletAddress?: string;
  merchantDetails?: MerchantDetails[];
}

export interface PayoutTimeLine {
  operatorType: string;
  operatorName: string;
  requestUrl: string;
  requestParams: string;
  statusCode: string;
  operateTime: string;
  duration: number;
  responseBody: string;
  title: string;
  subTitle: string;
  requestResult: boolean;
}

export interface MerchantBalance {
  merchantId: string;
  merchantName: string;
  availableBalance: number;
  payoutAllowed: boolean;
}

export interface TenantBalanceResponse {
  minimumAmount: number;
  maximumAmount: number;
  totalAvailableBalance: number;
  merchantBalances: MerchantBalance[];
}

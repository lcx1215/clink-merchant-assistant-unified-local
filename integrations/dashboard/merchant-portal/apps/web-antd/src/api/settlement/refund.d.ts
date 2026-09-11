export interface PaymentAmount {
  amount: number;
  currency: string;
}

export interface SettlementCurrencyAmount {
  amount: number;
  currency: string;
}

export interface FeeAmount {
  amount: number;
  currency: string;
}

export interface RefundAmountTotal {
  amount: number;
  currency: string;
}

export interface RefundSettleCurrencyAmountTotal {
  amount: number;
  currency: string;
}

export interface RefundAmount {
  amount: number;
  currency: string;
}

export interface RefundSettlementCurrencyAmount {
  amount: number;
  currency: string;
}

export interface RefundDetailList {
  refundAmount: RefundAmount;
  refundSettlementCurrencyAmount: RefundSettlementCurrencyAmount;
  reference?: any;
}

export interface NetSettlementAmount {
  amount: number;
  currency: string;
}

export interface FeeDetailList {
  /**
   * - DISPUTE_FEE - 争议费
   * - PROCESSING_FEE - 手续费
   */
  feeType: 'DISPUTE_FEE' | 'PROCESSING_FEE';
  amount: PaymentAmount;
}

export interface SettlementPaymentDetail {
  orderId: string;
  exchangeRate?: any;
  paymentAmount: PaymentAmount;
  settlementCurrencyAmount: SettlementCurrencyAmount;
  feeAmount: FeeAmount;
  refundAmountTotal: RefundAmountTotal;
  refundSettleCurrencyAmountTotal: RefundSettleCurrencyAmountTotal;
  refundDetailList?: RefundDetailList[];
  netSettlementAmount: NetSettlementAmount;
  channelIncomeAmount?: {
    amount: number;
    currency: string;
    field: string;
  };
  // 税相关
  taxAmount: PaymentAmount;
  settlementTaxAmount: PaymentAmount;
  // 手续费相关
  feeDetailList: FeeDetailList[];
  // 争议金额
  disputeAmount: null | PaymentAmount;
  // 争议费结算金额
  disputeSettleCurrencyAmount: null | PaymentAmount;
}

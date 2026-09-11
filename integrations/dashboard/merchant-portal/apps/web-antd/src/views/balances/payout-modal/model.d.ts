export interface MerchantBalance {
  /** 商户ID */
  id: string;
  /** 商户名称 */
  name: string;
  /** 可提现余额 */
  balance: number;
  /** 是否为当前商户 */
  isCurrent?: boolean;
  /** 是否允许提现 */
  payoutAllowed: boolean;
}

export interface MerchantBalanceWithPayout extends MerchantBalance {
  /**
   * 提现的金额 输入框使用
   */
  amount: number;
}

export interface PayoutFormParams {
  merchantSettlementId?: string;
  cryptoCurrency?: string;
  desc?: string;
}

export interface AmountLimit {
  max: number;
  min: number;
  enable: boolean;
  availableBalance: number;
}

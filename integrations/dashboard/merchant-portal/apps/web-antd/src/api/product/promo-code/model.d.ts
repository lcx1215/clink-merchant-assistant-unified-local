/**
 * 促销码信息类型定义
 */
export interface PromotionCodeRequestData {
  /**
   * 客户可见的促销码
   */
  code?: string;

  /**
   * 仅限首单（true-是，false-否）
   */
  firstOrderOnly?: boolean;

  /**
   * 限定客户ID列表，为空表示不限定
   */
  restrictedCustomerIds?: string[];

  /**
   * 最低消费金额（多货币支持）
   * key: 货币类型（如USD、CNY）
   * value: 对应货币的最低消费金额
   */
  minimumSpend?: Record<string, number>;

  /**
   * 单客户赎回次数限制
   */
  perCustomerRedemptionLimit?: number;

  /**
   * 促销码最大使用次数限制
   */
  maxRedemptionLimit?: number;

  /**
   * 促销码有效期开始时间（13位时间戳，毫秒级）
   */
  validPeriodStart?: number;

  /**
   * 促销码有效期结束时间（13位时间戳，毫秒级）
   */
  validPeriodEnd?: number;
}

export interface PromoCodeInfo {
  promotionCodeId: string;
  code: string;
  firstOrderOnly: boolean;
  redemptionCount: number;
  maxRedemptionLimit?: number;
  validPeriodEnd: number;
  createTime: number;
  status: string;
  customers?: {
    customerId: string;
    email: string;
    name: string;
  }[];
  couponId: string;
  minimumSpend?: { [currency: string]: number };
  currency?: any;
  amount?: any;
}

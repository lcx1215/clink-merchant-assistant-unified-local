import { ApplyType, DiscountType, DurationType } from './enums';

/**
 * 优惠券创建请求
 */
export interface CouponCreateRequest {
  /**
   * 优惠券ID
   */
  couponId?: string;
  /**
   * 优惠券名称
   */
  couponName: string;
  /**
   * 折扣类型
   */
  discountType: DiscountType;
  /**
   * 百分比折扣值，仅当discountType为PERCENTAGE时有效
   */
  percentage?: number;
  /**
   * 固定金额折扣，支持多货币，仅当discountType为FIXED_AMOUNT时有效
   */
  fixedAmounts?: { [key: string]: string };
  /**
   * 适用类型
   */
  applyType: ApplyType;
  /**
   * 适用产品ID列表
   */
  applicableProducts?: string[];
  /**
   * 适用产品价格
   */
  applicablePrices?: { [productId: string]: string[] };
  /**
   * 持续时间类型
   */
  durationType: DurationType;
  /**
   * 有效月数，仅当durationType为REPEATING时有效
   */
  durationMonths?: number;
  /**
   * 最大赎回次数
   */
  maxRedemptionCount?: number;
  /**
   * 有效期开始时间
   */
  validPeriodStart?: number;
  /**
   * 有效期结束时间
   */
  validPeriodEnd?: number;
  /**
   * 优惠码创建请求
   */
  promotionCodes?: PromotionCodeCreateRequest[];
}

/**
 * 优惠码创建请求
 */
export interface PromotionCodeCreateRequest {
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
  minimumSpend?: { [key: string]: number };
  /**
   * 单客户赎回次数限制
   */
  perCustomerRedemptionLimit?: number;
  /**
   * 促销码最大使用次数限制
   */
  maxRedemptionLimit?: number;
  /**
   * 促销码有效期开始时间
   */
  validPeriodStart?: number;
  /**
   * 促销码有效期结束时间
   */
  validPeriodEnd?: number;
}

export interface CouponInfo {
  couponId: string;
  couponName: string;
  discountType: string;
  percentage: number;
  fixedAmounts?: { [currency: string]: number };
  durationType: string;
  durationMonths: number;
  maxRedemptionCount: number;
  redeemedCount: number;
  validPeriodEnd?: any;
  createdTime?: any;
  valid: boolean;
  currency?: any;
  amount?: any;
  terms: string;
  createTime: string;
  applicablePrices?: { [productId: string]: string[] };
  applicableProducts?: string[];
  mirroring: boolean;
}

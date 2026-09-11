/**
 * 折扣类型枚举
 */
export enum DiscountType {
  FIXED_AMOUNT = 'FIXED_AMOUNT',
  PERCENTAGE = 'PERCENTAGE',
}

/**
 * 适用类型枚举
 */
export enum ApplyType {
  NONE = 'NONE',
  PRICE = 'PRICE',
  PRODUCT = 'PRODUCT',
}

/**
 * 持续时间类型枚举
 */
export enum DurationType {
  FOREVER = 'FOREVER',
  ONCE = 'ONCE',
  REPEATING = 'REPEATING',
}

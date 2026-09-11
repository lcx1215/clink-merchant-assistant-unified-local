import type { PriceCurrencyOption } from './model';

export interface ExtInfoBo {
  auditStatus: string;
  priceCurrencyOptions: PriceCurrencyOption;
}

export interface PriceSnapshotVoList {
  snapshotId: string;
  priceId: string;
  productId: string;
  currency: string;
  snapshotPrice: number;
  priceType: string;
  recurringDetails: string;
  priority?: any;
  isActive: string;
  extInfoBo: ExtInfoBo;
}

export interface RecurringDetails {
  /**
   * 订阅周期单位（如 day，month，year）,可用值:day,week,month,year
   */
  interval?: string;
  /**
   * 周期计数，例如每 3 个月计费一次
   */
  interval_count?: number;
  /**
   * 试用期天数
   */
  trial_period_days?: number;
  /**
   * 订阅定价模式,可用值:FLAT_RATE,PER_SEAT,TIERED,USAGE_BASED
   */
  pricing_model?: string;
  /**
   * 定义单位转换规则
   * 目前是填写数量使用
   */
  transform_quantity?: {
    /**
     * 单位转换比例，例如按 1024 转换
     * 就是数量的字段
     */
    divideBy?: string;
    /**
     * 目前用不上
     */
    round?: string;
  };
}

export interface Price {
  priceId: string;
  merchantId: string;
  productId: string;
  currency: string;
  unitAmount: number;
  priceType: string;
  recurringDetails: RecurringDetails;
  priority?: any;
  isActive: string;
  extInfoBo: ExtInfoBo;
  priceSnapshotVoList: PriceSnapshotVoList[];
  createTime: string;
  updateTime: string;
  /**
   * 表单使用 实际不会有这个字段
   * 新增产品 / 编辑价格会用到
   */
  isDefaultPrice?: boolean;
}

export {};

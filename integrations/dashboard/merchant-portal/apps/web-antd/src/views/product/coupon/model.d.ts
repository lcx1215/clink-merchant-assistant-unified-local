import type { CurrencyInput } from '../components/model';

import type { ProductOption, ProductOptionPrice } from '#/api/product/model';

export interface PriceWithProduct {
  label: string;
  priceId: string;
  /**
   * 价格信息 不需要快照信息
   */
  priceInfo: ProductOptionPrice;
  /**
   * 归属的商品id 提交需要使用
   */
  productId: string;
  /**
   * 产品名称 需要展示
   */
  productName: string;
  value: string;
}

export interface TransformProductWithPriceOption {
  label: string;
  value: string;
  productId: string;
  /**
   * 商品信息 priceVoList里参数太多 不需要
   */
  productInfo: Omit<ProductOption, 'priceVoList'>;
  /**
   * 存放价格信息
   */
  options?: PriceWithProduct[];
  /**
   * 商品价格数量
   */
  optionsSize: number;
  disabled?: boolean;
}

export interface PriceDTO {
  /**
   * 商品id -> 价格id数组
   */
  [productId: string]: string[];
}

/**
 * 优惠券表单类型
 */
interface CouponFormModelValue {
  /**
   * 优惠券名称
   */
  name: string;
  /**
   * 自定义ID 可选
   */
  id?: string;
  /**
   * 优惠券类型 百分比/固定金额
   */
  type: string;
  /**
   * 优惠券(百分比)
   */
  percentage?: string;
  /**
   * 优惠券(固定金额)
   */
  fixedAmountList: CurrencyInput[];
  /**
   * 应用到产品/价格/无  字典取值
   */
  applyToProductOrPrice: string;
  /**
   * 产品/价格ID数组  需要调用组件ref来获取真正的勾选
   */
  applyIdListForProduct: string[];
  applyIdListForPrice: string[];
  /**
   * 优惠券有效期类型 字典取值
   */
  durationType: string;
  /**
   * 优惠券有效期(月)
   */
  durationForMonth: string;
  /**
   * 限制日期 radio
   */
  limitDateEnable: boolean;
  /**
   * 限制兑换日期
   */
  limitDate: string;
  /**
   * 限制次数 radio
   */
  limitCountEnable: boolean;
  /**
   * 限制兑换次数
   */
  limitCount: string;
  /**
   * code 动态表单
   */
  codeEnable: boolean;
  /**
   * 最后的代码 动态表单 通过ref获取
   * 实际不需要该字段
   */
  codeList?: any[];
}

export interface CodesFormFields {
  /**
   * 优惠券代码
   */
  code?: string;
  /**
   * 仅适用于首个订单
   */
  firstTimeEnable?: boolean;
  /**
   * 特定客户优惠券
   */
  customerEnable?: boolean;
  customerIds?: string[];

  /**
   * 限制单个客户兑换次数
   */
  limitCustomerTimesEnable?: boolean;
  limitCustomerTimes?: string;

  /**
   * 限制兑换次数
   */
  limitTimesEnable?: boolean;
  limitTimes?: string;
  /**
   * 有效日期
   */
  validDateEnable?: boolean;
  validDate?: string | undefined;
  /**
   * 最小金额要求
   */
  minAmountEnable?: boolean;
  minAmountList?: any[];
  /**
   * 折叠状态
   */
  fold?: boolean;
  /**
   * 必须给ID 否则会乱序
   */
  _id: string;
}

export interface CodesFormFieldsWithAmount extends CodesFormFields {
  /**
   * 金额 子表单
   */
  amountList: CurrencyInput[];
}

interface CurrencyAndAmount {
  /**
   * currency 币种
   * amount 币种符号+金额
   */
  currency: string;
  amount: string;
}

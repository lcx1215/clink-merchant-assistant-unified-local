export interface PriceConfigResp {
  currencyMinAmount: {
    // 币种: 最小金额
    [key: string]: number;
  };
  currencyMaxAmount: {
    // 币种: 最大金额
    [key: string]: number;
  };
  // 最大免费天数
  productFreeTrialMaxDays: number;
  // 最小免费天数
  productFreeTrialMinDays: number;
}

export interface PriceCurrencyOption {
  [key: string]: {
    unitAmount: number;
  };
}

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

export interface PriceVoList {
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

export interface Product {
  productId: string;
  tenantId: string;
  merchantId: string;
  merchantName: string;
  isActive: string;
  name: string;
  localizedNames?: Record<string, string>;
  description: string;
  defaultPrice: string;
  image: string;
  imageUrl: string;
  taxCategory: string;
  priceVoList: PriceVoList[];
  createTime: string;
  updateTime: string;
  mirroring: boolean;
}

export interface ProductOptionPrice
  extends
    Partial<
      Omit<
        PriceVoList,
        | 'currency'
        | 'isActive'
        | 'priceId'
        | 'priceSnapshotVoList'
        | 'productId'
        | 'unitAmount'
      >
    >,
    Pick<
      PriceVoList,
      'currency' | 'isActive' | 'priceId' | 'productId' | 'unitAmount'
    > {}

export interface ProductOption
  extends
    Partial<
      Omit<Product, 'image' | 'imageUrl' | 'name' | 'priceVoList' | 'productId'>
    >,
    Pick<Product, 'image' | 'imageUrl' | 'name' | 'productId'> {
  priceVoList: ProductOptionPrice[];
}

/**
 * 表单使用 字段不一致
 */
export interface ProductFormData extends Omit<Product, 'priceVoList'> {
  // 字段不一致 这个叫bo
  priceBoList?: PriceVoList[];
}

export {};

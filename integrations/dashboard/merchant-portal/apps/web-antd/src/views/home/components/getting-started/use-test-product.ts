import type { Product } from '#/api/product/model';

import { productList } from '#/api/product';

/**
 * 上线指引「测试商品」判定结果：商户当前是否有真实产品，以及用于生成测试
 * checkoutUrl 的首个产品与其默认价 id。
 *
 * 判定源统一为「商户到底有没有真实产品」（后端也据此把第二步置完成），故第二步
 * 完成态展示与第三步生成逻辑共用此结果，不再看会话内点选的价格模式。
 */
export interface TestProductResult {
  /** 选中价格的币种（用于 checkout originalCurrency，避免写死 USD 与真实价冲突） */
  currency?: string;
  /** 是否存在真实产品（有任意产品即 true）；false 时按临时一次性订单处理 */
  hasProduct: boolean;
  /** 选中价格 priceId；无可用价（归档/仅订阅/缺金额）时 undefined，调用方兜底临时单 */
  priceId?: string;
  /** 选中的产品；无可用产品时为 null */
  product: null | Product;
  /** 选中产品 id */
  productId?: string;
  /** 选中价格的单价金额（用于 checkout originalAmount，避免写死 10 与真实价冲突） */
  unitAmount?: number;
}

/** 产品处于上架态（isActive '1' 上架 / '0' 归档，同 product/detail） */
function isActiveProduct(product: Product): boolean {
  return product.isActive === '1';
}

/**
 * 从产品挑一条可用于测试 checkout 的一次性价格：优先默认价，其次任意一条。
 * 仅接受 ONETIME（订阅价不能走一次性 checkout）且金额有效（typeof number 含 0，排除 null/undefined）。
 */
function pickUsablePrice(product: Product) {
  const prices = product.priceVoList ?? [];
  const usable = prices.filter(
    (p) =>
      p.priceType === 'ONETIME' &&
      typeof p.unitAmount === 'number' &&
      p.currency,
  );
  return usable.find((p) => p.priceId === product.defaultPrice) ?? usable[0];
}

/**
 * 实时查询商户产品判定测试商品。取多条（后端默认按创建时间倒序）而非仅第一条，
 * 因最新产品可能已归档或只有订阅价——挑首个「上架 + 有可用一次性价」的产品，
 * 都挑不到则只返回 hasProduct（与后端第二步完成判定同源），priceId 留空由调用方兜底临时单。
 */
export async function resolveTestProduct(): Promise<TestProductResult> {
  const { rows } = await productList({ pageNum: 1, pageSize: 20 } as any);
  const products = rows ?? [];
  if (products.length === 0) {
    return { hasProduct: false, product: null };
  }
  for (const product of products) {
    if (!isActiveProduct(product)) {
      continue;
    }
    const price = pickUsablePrice(product);
    if (price) {
      return {
        hasProduct: true,
        product,
        productId: product.productId,
        priceId: price.priceId,
        unitAmount: price.unitAmount,
        currency: price.currency,
      };
    }
  }
  // 有产品但无可用一次性价（全归档/全订阅/缺金额）：hasProduct 保真，priceId 留空触发兜底临时单
  return { hasProduct: true, product: null };
}

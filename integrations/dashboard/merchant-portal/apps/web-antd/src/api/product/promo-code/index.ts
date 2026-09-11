import type { PromoCodeInfo, PromotionCodeRequestData } from './model';

import { requestClient } from '#/api/request';

/**
 * 停用促销码
 * @param codeId id
 * @returns void
 */
export function disablePromoCode(codeId: string) {
  return requestClient.putWithMsg<void>(`/promo/code/${codeId}/deactivate`);
}

/**
 * 激活促销码
 * @param codeId id
 * @returns void
 */
export function enablePromoCode(codeId: string) {
  return requestClient.putWithMsg<void>(`/promo/code/${codeId}/active`);
}

/**
 * 生成优惠券优惠码
 * @param couponId 优惠券ID
 * @param data data
 * @returns void
 */
export function generatePromoCode(
  couponId: string,
  data: PromotionCodeRequestData,
) {
  return requestClient.postWithMsg<void>(`/promo/code/${couponId}`, data);
}

/**
 * 优惠券促销码列表
 * @param couponId 优惠券ID
 * @returns list
 */
export function promoCodeList(couponId: string) {
  return requestClient.get<any[]>(`/promo/code/${couponId}/list`);
}

/**
 * 详情
 * @param codeId codeid
 * @returns data
 */
export function promoCodeInfo(codeId: string) {
  return requestClient.get<PromoCodeInfo>(`/promo/code/${codeId}`);
}

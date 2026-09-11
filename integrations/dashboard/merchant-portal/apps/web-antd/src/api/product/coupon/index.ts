import type { CouponCreateRequest, CouponInfo } from './model';

import type { PageQuery } from '#/api/common';

import dayjs from 'dayjs';

import { requestClient } from '#/api/request';

/**
 * 新增优惠券
 * @param data data
 * @returns void
 */
export function newCoupon(data: CouponCreateRequest) {
  return requestClient.postWithMsg<void>('/promo/coupon', data);
}

/**
 * 更新优惠券名称
 * @param data data
 * @param data.couponId 优惠券ID
 * @param data.name 优惠券名称
 * @returns void
 */
export function couponRename(data: { couponId: string; name: string }) {
  const { couponId, name } = data;
  return requestClient.putWithMsg<void>(`/promo/coupon/${couponId}/name`, {
    newName: name,
  });
}

/**
 * 根据优惠券ID查询优惠券信息
 * @param couponId id
 * @returns data
 */
export function couponInfo(couponId: string) {
  return requestClient.get<CouponInfo>(`/promo/coupon/${couponId}`);
}

/**
 * 删除优惠券
 * @param couponId id
 * @returns void
 */
export function couponDelete(couponId: string) {
  return requestClient.deleteWithMsg<void>(`/promo/coupon/${couponId}`);
}

/**
 * 分页查询优惠券信息
 * @param params params
 * @returns 分页
 */
export function couponList(params?: PageQuery) {
  // 服了  只能接口里改
  // 日期转时间戳 直接用日期不行吗 无语
  const { validPeriodEndRangeStart, validPeriodEndRangeEnd } = params ?? {};
  if (params && validPeriodEndRangeStart && validPeriodEndRangeEnd) {
    params.validPeriodEndRangeStart = dayjs(validPeriodEndRangeStart).valueOf();
    params.validPeriodEndRangeEnd = dayjs(validPeriodEndRangeEnd).valueOf();
  }

  return requestClient.get<any>('/promo/coupon/page', {
    params,
  });
}

import type { Rule } from 'ant-design-vue/es/form';
import type { Dayjs } from 'dayjs';

import type { CodesFormFieldsWithAmount } from './model';

import type { PromotionCodeRequestData } from '#/api/product/promo-code/model';

import dayjs from 'dayjs';

export const disabledDate = (current: Dayjs) => {
  return current && current.isBefore(dayjs().subtract(1, 'days'));
};

export const dateTimeRule: Rule = {
  required: true,
  message: '日期时间需要大于当前时间',
  validator: (_, current) => {
    // 是否在今天日期之前
    const now = dayjs();
    const isBeforeDate = dayjs(current).isBefore(now);
    if (isBeforeDate) {
      return Promise.reject(new Error('日期时间需要大于当前时间'));
    }
    return Promise.resolve();
  },
};

// 格式化兑换信息
export function formatRedeemedCount(data: {
  maxRedemptionCount: number;
  redeemedCount: number;
}) {
  const { redeemedCount, maxRedemptionCount } = data;
  if (!maxRedemptionCount) {
    return redeemedCount;
  }
  return `${redeemedCount} / ${maxRedemptionCount}`;
}

/**
 * 将 促销码 表单参数转为提交参数
 * @param data 表单参数
 * @returns 提交参数
 */
export function transformPromoCodeFormData(data?: CodesFormFieldsWithAmount) {
  const requestData: Partial<PromotionCodeRequestData> = {
    code: data?.code,
    firstOrderOnly: data?.firstTimeEnable,
  };
  // 客户id
  if (data?.customerEnable && (data.customerIds?.length ?? 0) > 0) {
    requestData.restrictedCustomerIds = data.customerIds;
  }
  // 限制单个客户兑换次数
  if (data?.limitCustomerTimesEnable && data?.limitCustomerTimes) {
    requestData.perCustomerRedemptionLimit = Number(data.limitCustomerTimes);
  }
  // 限制兑换次数
  if (data?.limitTimesEnable && data?.limitTimes) {
    requestData.maxRedemptionLimit = Number(data.limitTimes);
  }
  // 到期时间
  if (data?.validDateEnable && data?.validDate) {
    requestData.validPeriodEnd = dayjs(data.validDate).valueOf();
  }
  // 最小金额限制
  if (data?.amountList && data.amountList.length > 0) {
    const obj: Record<string, number> = {};
    data.amountList.forEach(({ currency, unitAmount }) => {
      obj[currency ?? ''] = Number(unitAmount);
    });
    requestData.minimumSpend = obj;
  }

  return requestData as PromotionCodeRequestData;
}

/* eslint-disable unicorn/prefer-ternary */
/* eslint-disable @typescript-eslint/no-non-null-assertion */
import type { Dayjs } from 'dayjs';

import type { OverviewInfo, TodayData } from './api/model';

import { computed, onUnmounted, ref, shallowRef } from 'vue';

import { createGlobalState } from '@vueuse/core';
import dayjs from 'dayjs';
import utcPlugin from 'dayjs/plugin/utc';
import { difference } from 'lodash-es';

import {
  getMerchantSymbol,
  homeMerchantDataToday,
  homeMerchantOverview,
} from './api';

dayjs.extend(utcPlugin);

// 上周 -1 -7
const deductedDays = 7;
export const useTodayData = createGlobalState(() => {
  const data = shallowRef<Record<string, Record<string, TodayData>>>({});

  // 当天日期 需要从后端接口拿到正确的
  const todayDate = ref(dayjs());
  const todayFormatComputed = computed(() => {
    return todayDate.value.format('YYYY-MM-DD');
  });

  // 昨天的日期
  const yesterdayFormatComputed = computed(() => {
    return todayDate.value.subtract(1, 'day').format('YYYY-MM-DD');
  });

  // 当前选中的日期 默认取上周的日期
  const currentSelectDateDayjs = ref(dayjs().subtract(deductedDays, 'days'));
  const currentSelectDate = computed(() =>
    currentSelectDateDayjs.value.format('YYYY-MM-DD'),
  );

  function base(
    type: 'compareDay' | 'today' | 'yesterday',
    field: 'netAmount' | 'paymentAmount' | 'payments',
  ) {
    // const date =
    //   type === 'today' ? todayFormatComputed.value : currentDate.value;
    let date = todayFormatComputed.value;
    switch (type) {
      // 对比的
      case 'compareDay': {
        const compareDateArr = difference(Object.keys(data.value), [
          // 今天
          todayFormatComputed.value,
          // 昨天
          yesterdayFormatComputed.value,
        ]);
        if (compareDateArr.length === 1) {
          date = compareDateArr[0] ?? '';
        }
        break;
      }
      // 今天
      case 'today': {
        date = todayFormatComputed.value;
        break;
      }
      // 昨天
      case 'yesterday': {
        date = yesterdayFormatComputed.value;
        break;
      }
    }

    let total = 0;
    if (data.value[date]) {
      // Object.values(todayData.value[date]).forEach((item) => {
      //   total += item[field];
      // });
      const _total = data.value[date]!.total;
      if (_total) {
        total = _total[field];
      }
    }
    return total;
  }

  // 改为函数形式 每次都会调用 确保最新数据
  // amount
  const todayTotalAmount = () => base('today', 'paymentAmount');
  const yesterdayTotalAmount = () => base('yesterday', 'paymentAmount');
  const compareDayTotalAmount = () => base('compareDay', 'paymentAmount');

  // count
  const todayCount = () => base('today', 'payments');
  const yesterdayCount = () => base('yesterday', 'payments');
  const compareDayCount = () => base('compareDay', 'payments');

  // netAmount
  const todayNetAmount = () => base('today', 'netAmount');
  const yesterdayNetAmount = () => base('yesterday', 'netAmount');
  const compareDayNetAmount = () => base('compareDay', 'netAmount');

  const todayDataLoading = ref(false);

  /**
   * 会固定返回 date & (date -1) 两条数据
   * @param date 当前选中的时间 不传为当前时间戳
   */
  async function reloadTodayData(date?: Dayjs | string) {
    todayDataLoading.value = true;

    // 当天（第一次mount）date为空 取utc
    let realDate = date;
    console.log('date', date);
    if (realDate) {
      // 传入的时间为select触发 不需要做utc处理
      realDate = dayjs(realDate)
        .endOf('date') // 取当天结束时间即23:59:59
        .utc(false) // 转换为utc时间
        .startOf('date'); // 取0点时间
    } else {
      // 取后台时区的当天
      const resp = await homeMerchantDataToday();
      // 赋值从后端返回的今日日期
      todayDate.value = dayjs(resp.today);

      // 当前时间(带时分秒) -> 转utc -> 再转0点时间
      realDate = dayjs(resp.today)
        .endOf('date') // 取当天结束时间即23:59:59
        .utc(false) // 转换为utc时间
        .startOf('date') // 取0点时间
        .subtract(deductedDays, 'day');
    }

    const timestamp = dayjs(realDate).startOf('date').unix();

    try {
      const resp = await homeMerchantDataToday(timestamp);

      if (date) {
        // 设置当前时间
        currentSelectDateDayjs.value = dayjs(realDate);
      } else {
        // 第一次请求 默认设置当前时间为后台返回
        currentSelectDateDayjs.value = dayjs(resp.today).subtract(
          deductedDays,
          'day',
        );
      }
      // console.log('接口获取', resp.today);
      // 赋值图表数据
      data.value = resp.dataMap;
    } catch (error) {
      console.error(error);
    } finally {
      todayDataLoading.value = false;
    }
  }

  onUnmounted(() => {
    data.value = {};
  });

  return {
    data,
    todayDate,
    yesterdayFormatComputed,
    currentSelectDate,
    todayDataLoading,
    todayFormatComputed,
    currentSelectDateDayjs,
    reloadTodayData,

    todayTotalAmount,
    todayCount,
    todayNetAmount,

    yesterdayNetAmount,
    yesterdayCount,
    yesterdayTotalAmount,

    compareDayNetAmount,
    compareDayCount,
    compareDayTotalAmount,
  };
});

export const useOverviewData = createGlobalState(() => {
  const overviewData = shallowRef<Record<string, OverviewInfo>>({});

  const todayOverview = computed(() => {
    const today = dayjs().format('YYYY-MM-DD');
    return overviewData.value[today];
  });

  const overviewLoading = ref(false);

  async function loadOverviewData(startDate: number, endDate: number) {
    console.log('startDate', startDate);

    // console.log(
    //   'overview数据 start - end',
    //   dayjs.unix(start).format('YYYY-MM-DD'),
    //   dayjs.unix(end).format('YYYY-MM-DD'),
    // );

    try {
      overviewLoading.value = true;
      // 调试使用
      // await new Promise((resolve) => setTimeout(resolve, 1000));
      const resp = await homeMerchantOverview('day', startDate, endDate);

      overviewData.value = resp.dataMap;
    } catch (error) {
      console.error(error);
    } finally {
      overviewLoading.value = false;
    }
  }

  return {
    overviewData,
    todayOverview,
    loadOverviewData,
    overviewLoading,
  };
});

export const useMerchantCurrencySymbol = createGlobalState(() => {
  const symbol = ref('');

  async function loadMerchantSymbol() {
    symbol.value = await getMerchantSymbol();
  }

  return {
    symbol,
    loadMerchantSymbol,
  };
});

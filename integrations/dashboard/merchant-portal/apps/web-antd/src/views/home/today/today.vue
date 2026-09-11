<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { TodayData } from '../api/model';

import {
  computed,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { $t } from '@vben/locales';
import { getPopupContainer } from '@vben/utils';

import { useEventListener } from '@vueuse/core';
import { Card, DatePicker, Select, Skeleton } from 'ant-design-vue';
import dayjs from 'dayjs';
import * as echarts from 'echarts';
import { difference } from 'lodash-es';

import { useMerchantStore } from '#/store/merchant';
import { formatCurrencyAmount } from '#/utils/currency';

// import balancePng from '#/assets/balance.png';
import { ChartCard } from '../components';
import CompareWrapper from '../components/compare-wrapper.vue';
import { useMerchantCurrencySymbol, useTodayData } from '../data';
import Balance from './balance.vue';
import Payout from './payout.vue';

const chartDom = useTemplateRef('chartDom');
const chartInstance = shallowRef<echarts.ECharts>();

const options = [
  { label: 'Amount', value: 'amount' },
  { label: 'Count', value: 'count' },
  { label: 'Net Amount', value: 'netAmount' },
] as const;
type SelectValue = (typeof options)[number]['value'];
const currentType = ref<SelectValue>('amount');
// 主要是as const ide报错
const computedOptions = computed<any>(() => {
  return options;
});
const currentLabel = computed(() => {
  return options.find((item) => item.value === currentType.value)?.label ?? '-';
});

const {
  data,
  reloadTodayData,
  todayDataLoading,
  todayFormatComputed,
  currentSelectDateDayjs,
  todayDate,
  yesterdayFormatComputed,
  // 今天
  todayCount,
  todayNetAmount,
  todayTotalAmount,
  // 昨天
  yesterdayCount,
  yesterdayNetAmount,
  yesterdayTotalAmount,
  // 对比
  compareDayNetAmount,
  compareDayCount,
  compareDayTotalAmount,
} = useTodayData();

onMounted(reloadTodayData);

watch([data, currentType], ([currentData, type]) => {
  if (!currentData) {
    return;
  }
  // 当天时间 从后端获取
  const todayFormatString = todayFormatComputed.value;
  console.log('当天的时间 - 后端获取', todayFormatString);

  // 当天日期 如2022-12-12
  let todayXData: Record<string, TodayData> = {};
  // 赋值当天的数据
  if (currentData[todayFormatString]) {
    todayXData = currentData[todayFormatString];
  }

  // 昨天数据 固定不变 取今天日期-1
  const yesterdayDateString = yesterdayFormatComputed.value;
  let yesterdayXData: Record<string, TodayData> = {};
  if (currentData[yesterdayDateString]) {
    yesterdayXData = currentData[yesterdayDateString];
  }

  // 过滤 找到对比的日期
  const compareDateArr = difference(Object.keys(currentData), [
    // 今天
    todayFormatString,
    // 昨天
    yesterdayDateString,
  ]);
  console.log('对比的日期', compareDateArr);
  let comparisonXData: Record<string, TodayData> = {};
  let comparisonDateString = '';
  if (compareDateArr.length === 1) {
    comparisonDateString = compareDateArr[0]!;
    comparisonXData = currentData[compareDateArr[0]!]!;
  }
  // x轴 Object.keys(v)会排序不对
  const xSeries = Object.keys(todayXData)
    .sort()
    .filter((key) => key !== 'total');

  // 当前选中的type
  // const xType = type === 'amount' ? 'paymentAmount' : 'payments';

  let xType: keyof TodayData = 'paymentAmount';
  switch (type) {
    case 'amount': {
      xType = 'paymentAmount';
      break;
    }
    case 'count': {
      xType = 'payments';
      break;
    }
    case 'netAmount': {
      xType = 'netAmount';
      break;
    }
  }

  // 当天数据
  const yTodaySeries = Object.keys(todayXData)
    .sort()
    .filter((key) => key !== 'total')
    .map((key) => todayXData[key]![xType]);
  // 对比的数据
  const yYesterdaySeries = Object.keys(yesterdayXData)
    .sort()
    .filter((key) => key !== 'total')
    .map((key) => yesterdayXData[key]![xType]);
  // 对比的日期数据
  const yComparisonSeries = Object.keys(comparisonXData)
    .sort()
    .filter((key) => key !== 'total')
    .map((key) => comparisonXData[key]![xType]);

  // setOptions
  const option: echarts.EChartsOption = {
    grid: {
      left: '48px', // 距离容器左侧的距离
      right: '20px', // 距离容器右侧的距离
      bottom: '10%',
    },
    // 顶部的对比数据
    legend: {
      data: [todayFormatString, yesterdayDateString, comparisonDateString],
    },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
      },
      // 货币相关需要添加货币符号
      valueFormatter: (v) => {
        const str = ['netAmount', 'paymentAmount'].includes(xType)
          ? `${symbol.value}${formatCurrencyAmount(Number(v ?? 0), 'USD')}`
          : v;
        return str as string;
      },
    },
    xAxis: {
      type: 'category',
      data: xSeries,
      axisTick: {
        alignWithLabel: true,
      },
    },
    yAxis: {
      type: 'value',
    },
    series: [
      {
        data: yTodaySeries,
        type: 'line',
        itemStyle: {
          color: '#ACD4D6',
        },
        name: todayFormatString,
      },
      {
        data: yYesterdaySeries,
        type: 'line',
        itemStyle: {
          color: '#B5BAC0',
        },
        lineStyle: {
          type: 'dashed',
        },
        name: yesterdayDateString,
      },
      // 上一期对比数据
      {
        data: yComparisonSeries,
        type: 'line',
        itemStyle: {
          color: '#ACD4D6',
        },
        lineStyle: {
          type: 'dashed',
        },
        name: comparisonDateString,
      },
    ],
  };
  chartInstance.value?.setOption(option);
});

onMounted(() => {
  /**
   * 使用auto来占满宽度 100%无效
   */
  chartInstance.value = echarts.init(chartDom.value!, null, { width: 'auto' });
});

useEventListener('resize', () => {
  chartInstance.value?.resize({ animation: { duration: 300 } });
});

async function handleSelectDate(date: Dayjs | string) {
  console.log(date);
  // 取0点时间
  const c_date = dayjs(date);
  await reloadTodayData(c_date);
}

const disabledDate = (current: Dayjs) => {
  // console.log('todayDate', todayDate.value);
  const today = todayDate.value.subtract(2, 'days').endOf('day');
  // console.log(today.format('YYYY-MM-DD HH:mm:ss'));
  return current.isAfter(today);
};

const { symbol } = useMerchantCurrencySymbol();

const router = useRouter();
function formatAmount(amount: number) {
  return `${symbol.value}${formatCurrencyAmount(Number(amount), 'USD')}`;
}

const merchantStore = useMerchantStore();
</script>

<template>
  <div class="flex gap-6">
    <div class="flex-1">
      <ChartCard class="h-[400px]">
        <template #header-left>
          <div id="home-indicator" class="flex items-center gap-10">
            <div class="flex flex-col gap-3">
              <div class="flex items-center gap-[7px]">
                <!-- <img
                    :src="balancePng"
                    class="pointer-events-none size-[14px] select-none"
                  /> -->
                <span class="text-sm text-[#4B505D]">
                  {{ currentLabel }}
                </span>
              </div>
              <span class="text-2xl font-medium tabular-nums">
                <template v-if="currentType === 'amount'">
                  {{ formatAmount(todayTotalAmount()) }}
                </template>
                <template v-if="currentType === 'count'">
                  {{ todayCount() }}
                </template>
                <template v-if="currentType === 'netAmount'">
                  {{ formatAmount(todayNetAmount()) }}
                </template>
              </span>
            </div>

            <div class="flex flex-col gap-[10px]">
              <div class="flex items-center gap-[7px]">
                <span class="text-[#1a1a1a99]">
                  {{ $t('home.yesterday') }}
                </span>
              </div>
              <span class="text-2xl font-medium tabular-nums text-[#1a1a1a99]">
                <template v-if="currentType === 'amount'">
                  {{ formatAmount(yesterdayTotalAmount()) }}
                </template>
                <template v-if="currentType === 'count'">
                  {{ yesterdayCount() }}
                </template>
                <template v-if="currentType === 'netAmount'">
                  {{ formatAmount(yesterdayNetAmount()) }}
                </template>
              </span>
            </div>

            <div class="flex flex-col gap-[10px]">
              <div class="flex items-center gap-[7px]">
                <DatePicker
                  class="home-date-picker"
                  dropdown-class-name="today-date-picker"
                  :disabled="todayDataLoading"
                  :allow-clear="false"
                  input-read-only
                  v-model:value="currentSelectDateDayjs"
                  :disabled-date="disabledDate"
                  :show-today="false"
                  @change="handleSelectDate"
                >
                  <template #renderExtraFooter>
                    <div class="flex items-center justify-center gap-1">
                      <span class="text-[#1a1a1a]">
                        {{ $t('home.timezone') }}:
                      </span>
                      <span class="text-[#1a1a1a99]">{{
                        merchantStore.currentMerchant?.timezone
                      }}</span>
                    </div>
                  </template>
                </DatePicker>
              </div>
              <CompareWrapper :loading="todayDataLoading">
                <span
                  class="text-2xl font-medium tabular-nums text-[#1a1a1a99]"
                >
                  <template v-if="currentType === 'amount'">
                    {{ formatAmount(compareDayTotalAmount()) }}
                  </template>
                  <template v-if="currentType === 'count'">
                    {{ compareDayCount() }}
                  </template>
                  <template v-if="currentType === 'netAmount'">
                    {{ formatAmount(compareDayNetAmount()) }}
                  </template>
                </span>
              </CompareWrapper>
            </div>
          </div>
        </template>
        <template #header-right>
          <!-- <Segmented
              :disabled="todayDataLoading"
              v-model:value="currentType"
              :options="options"
            /> -->
          <div>
            <Select
              class="w-[120px]"
              :disabled="todayDataLoading"
              v-model:value="currentType"
              :options="computedOptions"
              :get-popup-container="getPopupContainer"
            />
          </div>
        </template>
        <template #default>
          <div
            v-show="!todayDataLoading"
            class="mt-4 w-full flex-1"
            ref="chartDom"
          ></div>
          <div
            v-show="todayDataLoading"
            class="mt-4 flex w-full flex-1 items-center justify-center p-4"
          >
            <Skeleton active />
          </div>
        </template>
      </ChartCard>
    </div>
    <div class="box-border flex w-[440px] flex-col justify-between space-y-5">
      <Card :body-style="{ padding: 0 }">
        <template #title>
          <span class="font-medium tracking-tight text-[#30343D]">
            {{ $t('home.balances') }}
          </span>
        </template>
        <template #extra>
          <a-button
            size="small"
            class="transition-all duration-200 active:scale-[0.97]"
            @click="() => router.push('/balances')"
          >
            {{ $t('home.view') }}
          </a-button>
        </template>
        <Balance />
      </Card>
      <Card :body-style="{ padding: 0 }">
        <template #title>
          <span class="font-medium tracking-tight text-[#30343D]">
            {{ $t('home.payouts') }}
          </span>
        </template>
        <template #extra>
          <a-button
            size="small"
            class="transition-all duration-200 active:scale-[0.97]"
            @click="() => router.push('/balances?tab=payouts')"
          >
            {{ $t('home.view') }}
          </a-button>
        </template>
        <Payout />
      </Card>
    </div>
  </div>
</template>

<style scoped lang="scss">
:deep(.ant-picker) {
  @apply text-sm;

  padding: 0;
  background-color: transparent;
  border: none;
}

:deep(.ant-picker-input) {
  border: none;
}

:deep(input.readonly) {
  cursor: pointer;
}

#home-indicator {
  & > div:not(:last-child) {
    position: relative;

    &::after {
      position: absolute;
      top: 0;
      right: -20px;
      bottom: 0;
      // 居中
      display: flex;
      width: 1px;
      height: 80%;
      margin: auto 0;
      content: '';
      background-color: #e5e5e5;
    }
  }
}
</style>

<style lang="scss">
.today-date-picker
  .ant-picker-cell-in-view.ant-picker-cell-today
  .ant-picker-cell-inner::before {
  border: none !important;
}
</style>

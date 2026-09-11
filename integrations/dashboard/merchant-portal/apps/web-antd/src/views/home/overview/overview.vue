<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import { computed, onMounted, ref } from 'vue';

import { cn } from '@vben/utils';

// watch(currentDate, (v) => {
//   console.log(v);
//   loadOverviewData(dayjs(v).valueOf());
// });
import { RangePicker, Space, Spin } from 'ant-design-vue';
import dayjs from 'dayjs';

import { $t } from '#/locales';
import { formatCurrencyAmount } from '#/utils/currency';

import CommonChart from '../components/common-chart.vue';
import { useMerchantCurrencySymbol, useOverviewData } from '../data';

const { loadOverviewData, overviewLoading } = useOverviewData();
// const { currentDate } = useTodayData();

const date = ref<[Dayjs, Dayjs]>([dayjs(), dayjs()]);
onMounted(async () => {
  // 默认7天
  const startDayjs = dayjs().utc(false).subtract(6, 'day');
  const start = startDayjs.startOf('date');
  // +7 兼容当天和选择时间的情况
  const end = startDayjs.add(6, 'day').startOf('date');

  date.value = [start, end];
  const startUnix = start.unix();
  const endUnix = end.unix();
  await loadOverviewData(startUnix, endUnix);
});

// 后端会把end时间+1day 这里需要-1
const rangePresets = ref([
  {
    label: $t('home.presetDate.last7Days'),
    value: [dayjs().add(-6, 'd'), dayjs()],
  },
  {
    label: $t('home.presetDate.last14Days'),
    value: [dayjs().add(-13, 'd'), dayjs()],
  },
  {
    label: $t('home.presetDate.last30Days'),
    value: [dayjs().add(-29, 'd'), dayjs()],
  },
  {
    label: $t('home.presetDate.last90Days'),
    value: [dayjs().add(-89, 'd'), dayjs()],
  },
]);

const rangePickerOpen = ref(false);

const chartType = ref<'bar' | 'line'>('bar');
async function handleConfirm() {
  rangePickerOpen.value = false;
  const [start, end] = date.value;
  // 相减 是否大于7天
  // 大于7天 切换为line chart
  chartType.value = end.diff(start, 'days') > 6 ? 'line' : 'bar';
  // 转换为unix时间戳 转utc时间必须放在前面
  const startUnix = start.utc(false).startOf('date').unix();
  const endUnix = end.utc(false).startOf('date').unix();
  await loadOverviewData(startUnix, endUnix);
}

const { symbol } = useMerchantCurrencySymbol();
const countFormat = computed(() => {
  return (count: number | string) => {
    return `${symbol.value}${formatCurrencyAmount(Number(count), 'USD')}`;
  };
});
</script>

<template>
  <div>
    <div :class="cn('my-6 flex items-center justify-between', 'bg-white p-4')">
      <span class="text-[20px] font-medium tracking-tight text-[#30343D]">
        {{ $t('home.overview') }}
      </span>
      <div :class="cn('items-center gap-2')">
        <span class="text-sm text-[#1a1a1a99]">
          {{ $t('home.dataRange') }}
        </span>
        <RangePicker
          :bordered="false"
          v-model:value="date"
          :presets="rangePresets"
          :open="rangePickerOpen"
          @click="rangePickerOpen = true"
        >
          <template #renderExtraFooter>
            <div class="flex items-center justify-end px-4 py-2">
              <Space>
                <a-button size="small" @click="rangePickerOpen = false">
                  {{ $t('home.action.cancel') }}
                </a-button>
                <a-button type="primary" size="small" @click="handleConfirm">
                  {{ $t('home.action.confirm') }}
                </a-button>
              </Space>
            </div>
          </template>
        </RangePicker>
      </div>
    </div>

    <div class="grid grid-cols-1 gap-6 lg:grid-cols-3">
      <Spin :spinning="overviewLoading">
        <CommonChart
          title="Gross Value"
          color="#B3CAD8"
          field="paymentAmount"
          path="/transactions"
          :query="{ type: '1' }"
          :type="chartType"
          :count-format="countFormat"
          :tool-tip-value-formatter="
            (v) => `${symbol}${formatCurrencyAmount(Number(v), 'USD')}`
          "
        />
      </Spin>
      <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.successfulPayments')"
          color="#ACD4D6"
          field="successfulPayments"
          path="/transactions"
          :query="{ type: '1,7,8' }"
          :type="chartType"
        />
      </Spin>
      <!-- <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.failedPayments')"
          color="#EBC1A8"
          field="failedPayments"
          path="/transactions"
          :query="{ type: '3' }"
        />
      </Spin> -->
      <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.authorizationRate')"
          color="#CEAEB9"
          field="authorizationRate"
          path="/transactions"
          type="line"
          :count-format="(v) => `${v}%`"
          :tool-tip-value-formatter="(v) => `${v}%`"
        />
      </Spin>
      <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.refunds')"
          color="#CB9B8F"
          field="refunds"
          path="/transactions"
          :query="{ type: '7,8' }"
          :type="chartType"
        />
      </Spin>
      <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.newCustomers')"
          color="#A6BAAF"
          field="newCustomers"
          path="/customers"
          :type="chartType"
        />
      </Spin>
      <Spin :spinning="overviewLoading">
        <CommonChart
          :title="$t('home.subscriptions')"
          color="#8D91AA"
          field="activeSubscriptionCount"
          path="/subscriptions"
          :query="{ status: '2' }"
          :type="chartType"
        />
      </Spin>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import { computed } from 'vue';

import { $t } from '@vben/locales';

import { RangePicker } from 'ant-design-vue';
import dayjs from 'dayjs';

interface RangeValue {
  /** 起始月份首日，格式 yyyy-MM-dd */
  start?: string;
  /** 结束月份末日，格式 yyyy-MM-dd */
  end?: string;
}

const props = defineProps<{ value: RangeValue }>();
const emit = defineEmits<{ 'update:value': [RangeValue] }>();

/** 月份区间快捷预设：近 3 个月 / 近 6 个月 / 今年 */
const rangePresets = computed(() => {
  const now = dayjs();
  return [
    {
      label: $t('balance.channelBills.preset.last3Months'),
      value: [now.subtract(2, 'month'), now] as [Dayjs, Dayjs],
    },
    {
      label: $t('balance.channelBills.preset.last6Months'),
      value: [now.subtract(5, 'month'), now] as [Dayjs, Dayjs],
    },
    {
      label: $t('balance.channelBills.preset.thisYear'),
      value: [now.startOf('year'), now] as [Dayjs, Dayjs],
    },
  ];
});

/** 受控值：把外部 yyyy-MM-dd 还原成 [Dayjs, Dayjs] */
const pickerValue = computed<[Dayjs, Dayjs] | undefined>(() => {
  const { start, end } = props.value;
  if (!start || !end) return undefined;
  return [dayjs(start), dayjs(end)];
});

/** 选中后换算成后端格式：起始月首日、结束月末日 */
function emitRange(range: [Dayjs, Dayjs] | null) {
  if (!range || !range[0] || !range[1]) {
    emit('update:value', {});
    return;
  }
  const [s, e] = range;
  emit('update:value', {
    start: s.startOf('month').format('YYYY-MM-DD'),
    end: e.endOf('month').format('YYYY-MM-DD'),
  });
}

function onChange(dates: any) {
  emitRange(dates as [Dayjs, Dayjs] | null);
}

/** 禁选未来月份：晚于当月的一律不可选 */
function disabledDate(current: Dayjs) {
  return !!current && current.isAfter(dayjs().endOf('month'));
}
</script>

<template>
  <div class="cb-month-range flex items-center gap-2">
    <span class="text-[#1a1a1a99]">
      {{ $t('balance.channelBills.dateRange') }}
    </span>
    <RangePicker
      :value="pickerValue"
      picker="month"
      :allow-clear="false"
      :presets="rangePresets"
      :disabled-date="disabledDate"
      class="cb-month-range-picker"
      @change="onChange"
    />
  </div>
</template>

<style lang="scss" scoped>
.cb-month-range {
  width: fit-content;
  max-width: 100%;
}

.cb-month-range-picker {
  :deep(.ant-picker-input) > input {
    font-size: 12.5px;
    color: #1e293b;
  }
}
</style>

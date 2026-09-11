<script setup lang="ts">
import type { CommonTooltipOption } from 'echarts/types/src/util/types.js';

import type { OverviewInfo } from '../api/model';

import { onMounted, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  FullscreenExitOutlined,
  FullscreenOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import { useEventListener, useFullscreen } from '@vueuse/core';
import { Card } from 'ant-design-vue';
import * as echarts from 'echarts';
import { isFunction } from 'lodash-es';

import { useOverviewData } from '../data';
import { chartPadding } from './common';

interface Props {
  field: keyof OverviewInfo;
  /**
   * 需要跳转的路径
   */
  path?: string;
  /**
   * 左上角标题
   */
  title: string;
  /**
   * 柱状图颜色
   */
  color?: string;
  /**
   * 路由参数
   */
  query?: Record<string, string>;
  type?: 'bar' | 'line';
  /**
   * 格式化count
   */
  countFormat?: (count: number | string) => string;
  toolTipValueFormatter?: CommonTooltipOption<any>['valueFormatter'];
}

const props = withDefaults(defineProps<Props>(), {
  path: undefined,
  color: '#1677ff',
  query: undefined,
  type: 'bar',
  countFormat: undefined,
  toolTipValueFormatter: undefined,
});

const chartDom = useTemplateRef('chartDom');
const chartInstance = shallowRef<echarts.ECharts>();

onMounted(() => {
  /**
   * 使用auto来占满宽度 100%无效
   */
  chartInstance.value = echarts.init(chartDom.value!, null, { width: 'auto' });
});

useEventListener('resize', () => {
  chartInstance.value?.resize({ animation: { duration: 300 } });
});

const { overviewData } = useOverviewData();

const count = ref<number | string>(0);
watch(overviewData, (v) => {
  if (!v) {
    return;
  }
  // 记录总数
  if (Reflect.has(v, 'total')) {
    const total = v.total?.[props.field] ?? 0;
    count.value = isFunction(props.countFormat)
      ? props.countFormat(total)
      : total;
  }

  // x轴 Object.keys(v)会排序不对
  const xSeries = Object.keys(v)
    .sort()
    .filter((key) => key !== 'total');
  // console.log(v);
  // console.log(xSeries);
  // y轴
  const ySuccessSeries = Object.keys(v)
    .sort()
    .filter((key) => key !== 'total')
    .map((key) => v[key]![props.field]);

  const option: echarts.EChartsOption = {
    grid: chartPadding,
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
      },
      valueFormatter: props.toolTipValueFormatter ?? undefined,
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
        data: ySuccessSeries,
        type: props.type,
        barWidth: 15,
        itemStyle: {
          color: props.color,
        },
      },
    ],
  };
  chartInstance.value?.setOption(option);
});

const router = useRouter();
function handlePush() {
  if (props.path) {
    router.push({ path: props.path, query: props.query });
  }
}

const chartWrapper = useTemplateRef<HTMLDivElement>('chartWrapper');
const { isFullscreen, toggle: toggleFullscreen } = useFullscreen(chartWrapper);
</script>

<template>
  <div ref="chartWrapper" class="h-[400px]">
    <Card
      class="!flex h-full flex-col"
      :body-style="{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        padding: '12px 20px',
      }"
    >
      <template #title>
        <span class="text-[16px] font-semibold leading-[28px]">
          {{ title }}
        </span>
      </template>
      <template #extra>
        <a-button
          size="small"
          class="transition-all duration-200 active:scale-[0.97]"
          @click="handlePush"
        >
          <div class="flex items-center justify-center gap-1">
            <span>{{ $t('home.viewMore') }}</span>
            <RightOutlined class="text-[10px]" />
          </div>
        </a-button>
      </template>
      <div class="flex items-center justify-between">
        <span class="text-lg font-semibold tabular-nums text-[#30343D]">
          {{ count }}
        </span>
        <div
          class="flex cursor-pointer items-center gap-1 rounded-md p-1.5 text-[#1a1a1a66] transition-all duration-200 hover:bg-slate-100 hover:text-[#1a1a1a] active:scale-95"
          @click="toggleFullscreen()"
        >
          <FullscreenOutlined
            v-if="!isFullscreen"
            :style="{ fontSize: '16px' }"
          />
          <FullscreenExitOutlined v-else :style="{ fontSize: '16px' }" />
        </div>
      </div>
      <div class="size-full flex-1" ref="chartDom"></div>
    </Card>
  </div>
</template>

<script setup lang="ts">
import { onMounted, shallowRef, useTemplateRef } from 'vue';

import { RightOutlined } from '@ant-design/icons-vue';
import { useEventListener } from '@vueuse/core';
import { Divider, Tag } from 'ant-design-vue';
import * as echarts from 'echarts';

import { ChartCard } from '../components';

const chartDom = useTemplateRef('chartDom');
const chartInstance = shallowRef<echarts.ECharts>();

onMounted(() => {
  const option: echarts.EChartsOption = {
    xAxis: {
      type: 'category',
      data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'],
    },
    yAxis: {
      type: 'value',
    },
    series: [
      {
        data: [820, 932, 901, 934, 1290, 1330, 1320],
        type: 'line', // 使用线型图作为面积图的基础
        areaStyle: {
          opacity: 0.8,
          color: new echarts.graphic.LinearGradient(
            0,
            0,
            0,
            1,
            [
              {
                offset: 0,
                color: 'rgb(46, 182, 228)', // 起始颜色
              },
              {
                offset: 1,
                color: 'rgb(137, 219, 248)', // 结束颜色
              },
            ],
            false,
          ),
        },
        smooth: true, // 使线条平滑
      },
    ],
  };

  /**
   * 使用auto来占满宽度 100%无效
   */
  chartInstance.value = echarts.init(chartDom.value!, null, { width: 'auto' });
  chartInstance.value.setOption(option);
});

useEventListener('resize', () => {
  chartInstance.value?.resize({ animation: { duration: 300 } });
});
</script>

<template>
  <ChartCard class="h-[400px]">
    <template #header-left>
      <div class="flex items-center gap-1">
        <span class="text-xl font-semibold">
          {{ $t('home.authorizationRate') }}
        </span>
        <Tag size="small">95%</Tag>
      </div>
    </template>
    <template #header-right>
      <a-button size="small">
        <div class="flex items-center justify-center gap-1">
          <span>{{ $t('home.viewMore') }}</span>
          <RightOutlined class="text-[10px]" />
        </div>
      </a-button>
    </template>
    <template #header-bottom>
      <div class="flex items-center">
        <span class="text-xl font-bold text-red-500"> 暂无字段 </span>
        <Divider type="vertical" />
        <!-- <span class="text-sm text-[#8A8F9E]">80 previous period</span> -->
      </div>
    </template>
    <template #default>
      <div class="size-full" ref="chartDom"></div>
    </template>
  </ChartCard>
</template>

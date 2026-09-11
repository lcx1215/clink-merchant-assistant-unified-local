<script setup lang="ts">
import type { EchartsUIType } from '@vben/plugins/echarts';

import { computed, nextTick, ref, watch } from 'vue';

import { EchartsUI, useEcharts } from '@vben/plugins/echarts';

import { $t } from '#/locales';

defineOptions({
  name: 'DataInsightFunnel',
});

const props = defineProps<{
  steps: Array<{
    label: string;
    overallRate: number;
    stepRate: number;
    value: number;
  }>;
}>();

const funnelRef = ref<EchartsUIType>();
const { renderEcharts, resize } = useEcharts(funnelRef);

const funnelColors = ['#6bb8ff', '#8ed8bd', '#ffb56b', '#9aa7ff'];

const chartSteps = computed(() =>
  props.steps.map((step, index) => ({
    ...step,
    color: funnelColors[index % funnelColors.length],
    label: step.label || '-',
    value: Number(step.value || 0),
  })),
);

function formatPercent(value: number) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function renderFunnel() {
  if (chartSteps.value.length === 0) {
    renderEcharts({
      graphic: {
        left: 'center',
        style: {
          fill: '#98a2b3',
          fontSize: 12,
          text: $t('data-insights.coreMetrics.charts.noData'),
        },
        top: 'middle',
        type: 'text',
      },
      series: [],
    });
    return;
  }

  const maxValue = Math.max(...chartSteps.value.map((step) => step.value), 1);

  renderEcharts({
    animationDuration: 650,
    color: funnelColors,
    series: [
      {
        bottom: 10,
        data: chartSteps.value.map((step) => ({
          itemStyle: {
            color: step.color,
          },
          name: step.label,
          overallRate: step.overallRate,
          stepRate: step.stepRate,
          value: step.value,
        })),
        emphasis: {
          itemStyle: {
            opacity: 0.92,
          },
          label: {
            fontSize: 14,
            fontWeight: 800,
          },
        },
        gap: 2,
        label: {
          color: '#24324a',
          formatter: (params: any) =>
            `${params.name}\n${Number(params.value || 0).toLocaleString()}`,
          fontSize: 13,
          fontWeight: 650,
          lineHeight: 20,
          position: 'inside',
          show: true,
        },
        labelLine: { show: false },
        left: '8%',
        max: maxValue,
        maxSize: '88%',
        min: 0,
        minSize: '38%',
        orient: 'vertical',
        sort: 'none',
        top: 10,
        type: 'funnel',
        width: '84%',
      },
    ],
    tooltip: {
      formatter: (params: any) => {
        const data = params.data || {};
        const lines = [
          `<strong>${data.name || '-'}</strong>`,
          `${$t('data-insights.coreMetrics.charts.orderCount')}: ${Number(
            data.value || 0,
          ).toLocaleString()}`,
          `${$t('data-insights.coreMetrics.funnel.overall')}: ${formatPercent(
            data.overallRate,
          )}`,
        ];
        if (Number(params.dataIndex || 0) > 0) {
          lines.push(`${$t(
            'data-insights.coreMetrics.funnel.comparedWithPrevious',
            { rate: formatPercent(data.stepRate) },
          )}`);
        }
        return lines.join('<br/>');
      },
      trigger: 'item',
    },
  });
}

async function scheduleRenderFunnel() {
  await nextTick();
  renderFunnel();
  window.requestAnimationFrame(() => {
    resize();
  });
}

watch(() => props.steps, scheduleRenderFunnel, { deep: true, immediate: true });
</script>

<template>
  <div class="funnel">
    <div class="funnel-chart">
      <EchartsUI ref="funnelRef" height="260px" width="100%" />
    </div>
    <div class="funnel-rates">
      <div v-for="(step, index) in steps" :key="step.label" class="rate-item">
        <strong>{{ formatPercent(step.overallRate) }}</strong>
        <span>
          {{
            index === 0
              ? $t('data-insights.coreMetrics.funnel.overall')
              : $t('data-insights.coreMetrics.funnel.comparedWithPrevious', {
                  rate: formatPercent(step.stepRate),
                })
          }}
        </span>
      </div>
    </div>
  </div>
</template>

<style scoped>
.funnel {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  width: 100%;
  min-height: 280px;
  padding: 4px 0;
}

.funnel-chart {
  flex: 1;
  min-width: 0;
  max-width: 600px;
}

.funnel-rates {
  display: flex;
  flex: 0 0 120px;
  flex-direction: column;
  justify-content: space-around;
  min-height: 220px;
}

.rate-item {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.rate-item strong {
  color: #1f2937;
  font-size: 13px;
  font-weight: 800;
}

.rate-item span {
  color: #98a2b3;
  font-size: 12px;
  line-height: 1.2;
}

@media (max-width: 768px) {
  .funnel {
    align-items: stretch;
    flex-direction: column;
    gap: 10px;
  }

  .funnel-chart {
    max-width: none;
  }

  .funnel-rates {
    flex: none;
    flex-direction: row;
    min-height: auto;
  }
}
</style>

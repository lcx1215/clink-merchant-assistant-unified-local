<script setup lang="ts">
import { nextTick, useTemplateRef } from 'vue';

import {
  FullscreenExitOutlined,
  FullscreenOutlined,
} from '@ant-design/icons-vue';
import { useFullscreen } from '@vueuse/core';
import { Button, Tooltip } from 'ant-design-vue';

defineOptions({
  name: 'DataInsightChartPanel',
});

withDefaults(
  defineProps<{
    empty?: boolean;
    emptyText?: string;
    height?: string;
    pending?: boolean;
    title: string;
  }>(),
  {
    empty: false,
    emptyText: '',
    height: '320px',
    pending: false,
  },
);

const chartPanel = useTemplateRef<HTMLElement>('chartPanel');
const { isFullscreen, toggle } = useFullscreen(chartPanel as never);

async function handleFullscreen() {
  await toggle();
  await nextTick();
  window.dispatchEvent(new Event('resize'));
}
</script>

<template>
  <article ref="chartPanel" class="chart-panel">
    <div class="chart-panel-header">
      <h2>
        {{ title }}
        <slot name="title-extra"></slot>
      </h2>
      <div class="chart-panel-extra">
        <span
          v-if="pending"
          class="chart-panel-loading"
          aria-label="loading"
        ></span>
        <slot name="extra"></slot>
        <Tooltip :title="isFullscreen ? '退出全屏' : '全屏查看'">
          <Button
            class="chart-panel-fullscreen"
            shape="circle"
            size="small"
            type="text"
            :aria-label="isFullscreen ? '退出全屏' : '全屏查看'"
            @click="handleFullscreen"
          >
            <FullscreenExitOutlined v-if="isFullscreen" />
            <FullscreenOutlined v-else />
          </Button>
        </Tooltip>
      </div>
    </div>
    <div class="chart-panel-body" :style="{ minHeight: height }">
      <slot></slot>
      <div v-if="empty" class="chart-panel-empty">
        <span class="chart-panel-empty-icon i-lucide-chart-no-axes-column"></span>
        <strong>{{ emptyText }}</strong>
      </div>
    </div>
  </article>
</template>

<style scoped>
.chart-panel {
  position: relative;
  padding: 14px;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.chart-panel-extra {
  display: flex;
  align-items: center;
  gap: 8px;
}

.chart-panel-fullscreen {
  color: #667085;
}

.chart-panel-fullscreen:hover {
  color: #175cd3;
  background: #eff6ff;
}

.chart-panel-loading {
  width: 12px;
  height: 12px;
  border: 2px solid rgb(23 92 211 / 24%);
  border-top-color: #175cd3;
  border-radius: 50%;
  animation: chart-panel-spin 0.8s linear infinite;
}

.chart-panel-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.chart-panel h2 {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin: 0;
  color: #1d2939;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.5;
}

.chart-panel h2::before {
  display: inline-block;
  width: 7px;
  height: 7px;
  margin-right: 6px;
  content: '';
  vertical-align: 1px;
  background: #ff8a3d;
  border-radius: 2px;
}

.chart-panel-body {
  position: relative;
  width: 100%;
}

.chart-panel:fullscreen {
  display: flex;
  flex-direction: column;
  width: 100vw;
  height: 100vh;
  padding: 20px;
  background: #fff;
  border: 0;
  border-radius: 0;
}

.chart-panel:fullscreen .chart-panel-body {
  flex: 1;
  min-height: 0 !important;
}

.chart-panel:fullscreen .chart-panel-body > :deep(*) {
  height: 100% !important;
}

.chart-panel-empty {
  position: absolute;
  inset: 0;
  z-index: 1;
  display: flex;
  align-items: center;
  flex-direction: column;
  justify-content: center;
  gap: 10px;
  color: #98a2b3;
  pointer-events: none;
  background: rgb(255 255 255 / 86%);
  border-radius: 6px;
}

.chart-panel-empty-icon {
  width: 34px;
  height: 34px;
  color: #cbd5e1;
}

.chart-panel-empty strong {
  color: #667085;
  font-size: 13px;
  font-weight: 700;
}

@keyframes chart-panel-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>

<script setup lang="ts">
import { useTemplateRef } from 'vue';

import { cn } from '@vben/utils';

import { useFullscreen } from '@vueuse/core';

defineOptions({
  name: 'ChartCard',
});

const chartCard = useTemplateRef<HTMLDivElement>('chartCard');
const { isFullscreen, toggle } = useFullscreen(chartCard);

defineExpose({
  toggle,
  isFullscreen,
});
</script>

<template>
  <div
    ref="chartCard"
    :class="
      cn(
        'box-border flex flex-col rounded-xl border border-slate-100 bg-white p-5 shadow-[0_1px_3px_rgba(0,0,0,0.04)] transition-shadow duration-300 hover:shadow-[0_4px_16px_rgba(0,0,0,0.06)]',
        { 'p-10': isFullscreen },
      )
    "
  >
    <div class="flex w-full flex-col gap-[10px]">
      <div class="flex justify-between">
        <slot name="header-left"></slot>
        <slot name="header-right"></slot>
      </div>
      <slot name="header-bottom"></slot>
    </div>
    <slot name="default"></slot>
  </div>
</template>

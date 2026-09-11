<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card } from 'ant-design-vue';

interface Props {
  title: string;
  value: number | string;
}

defineProps<Props>();
</script>

<template>
  <Card size="small" :bordered="false">
    <div
      :class="cn('flex items-center justify-between gap-4', 'rounded-[6px]')"
    >
      <div :class="cn('flex flex-col')">
        <span :class="cn('text-[14px] font-medium text-[#1A1A1A99]')">
          {{ title }}
        </span>
        <span :class="cn('text-[20px] font-semibold')">
          {{ value ?? '0' }}
        </span>
      </div>
      <slot name="right"></slot>
    </div>
  </Card>
</template>

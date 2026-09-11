<script setup lang="ts">
import { cn } from '@vben/utils';

import { Checkbox } from 'ant-design-vue';

interface Props {
  options: {
    label: string;
    value: string;
  }[];
}

defineProps<Props>();
</script>

<template>
  <div class="grid grid-cols-3 gap-x-4 gap-y-2">
    <div
      :class="cn('rounded-[4px] border px-3 py-1.5')"
      v-for="item in options"
      :key="item.value"
    >
      <!-- 转为块级元素 点击可以触发label -->
      <Checkbox class="flex" :value="item.value">
        {{ item.label }}
      </Checkbox>
    </div>
  </div>
</template>

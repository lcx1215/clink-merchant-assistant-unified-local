<script setup lang="ts">
import { Divider } from 'ant-design-vue';

interface Data {
  icon: string;
  title: string;
  value: string;
}

defineProps<{
  bottom?: Data;
  top: Data;
}>();
</script>

<template>
  <div
    class="bg-gradient-to-r from-[#FF7C5B]/10 to-[#FF7C5B]/0 px-[20px] py-[18px]"
  >
    <div class="flex items-center gap-[6px]">
      <div
        class="flex size-[24px] items-center justify-center rounded-full bg-[#FAE2DD]"
      >
        <span class="text-[18px]" :class="[top.icon]"></span>
      </div>
      <Divider type="vertical" />
      <span class="whitespace-nowrap leading-[20px] text-[#30343D]">
        {{ top.title }} : {{ top.value }}
      </span>
    </div>
    <div v-if="bottom" class="mt-[16px] flex items-center gap-[6px]">
      <div
        class="flex size-[24px] items-center justify-center rounded-full bg-[#FAE2DD]"
      >
        <span class="text-[18px]" :class="[bottom.icon]"></span>
      </div>
      <Divider type="vertical" />
      <span class="whitespace-nowrap leading-[20px] text-[#30343D]">
        {{ bottom.title }} : {{ bottom.value }}
      </span>
    </div>
    <!-- 无bottom占位使用 -->
    <div v-else class="h-[40px]"></div>
  </div>
</template>

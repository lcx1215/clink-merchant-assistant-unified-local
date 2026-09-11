<script setup lang="ts">
import { computed } from 'vue';

const props = defineProps<{ code?: null | number | string }>();

const codeNum = computed(() => {
  if (props.code === null || props.code === undefined || props.code === '') {
    return null;
  }
  const n = Number(props.code);
  return Number.isNaN(n) ? null : n;
});

const tone = computed<'danger' | 'neutral' | 'success'>(() => {
  if (codeNum.value === null) return 'neutral';
  return codeNum.value < 400 ? 'success' : 'danger';
});

const text = computed(() => {
  if (codeNum.value === null) return '...';
  return tone.value === 'success'
    ? `${codeNum.value} OK ✓`
    : `${codeNum.value} ERR ✕`;
});
</script>

<template>
  <span
    :class="[
      'inline-flex items-center rounded-[10px] px-[7px] py-[1px] text-[11px] font-medium leading-4',
      tone === 'success' && 'bg-[#d6f5e4] text-[#009f6b]',
      tone === 'danger' && 'bg-[#fde6e9] text-[#d33a4b]',
      tone === 'neutral' && 'bg-[#eef1f6] text-[#525f7f]',
    ]"
  >
    {{ text }}
  </span>
</template>

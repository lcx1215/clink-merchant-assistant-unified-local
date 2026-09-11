<script setup lang="ts">
withDefaults(defineProps<{ title: string; withMarginBottom?: boolean }>(), {
  withMarginBottom: true,
});
</script>

<template>
  <div
    class="mt-[20px] text-[28px] font-bold"
    :class="{ 'mb-[8px]': withMarginBottom }"
  >
    {{ title }}
  </div>
</template>

<script setup lang="ts">
import { cn } from '@vben/utils';
</script>

<template>
  <div
    :class="
      cn(
        'flex items-center justify-between',
        'hover:cursor-pointer',
        'px-3 text-[14px] font-semibold',
      )
    "
  >
    <span class="text-primary">
      {{ $t('pages.common.clearFilter') }}
    </span>
  </div>
</template>

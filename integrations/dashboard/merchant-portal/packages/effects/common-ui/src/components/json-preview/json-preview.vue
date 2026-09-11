<script lang="ts" setup>
import VueJsonPretty from 'vue-json-pretty';
import 'vue-json-pretty/lib/styles.css';

import { $t } from '@vben/locales';

withDefaults(defineProps<{ data: any; showCopy?: boolean }>(), {
  showCopy: true,
});

const emit = defineEmits<{ copy: [string] }>();
</script>

<template>
  <div class="relative">
    <VueJsonPretty :data="data" :deep="3" :show-length="true" path="res" />
    <div v-if="showCopy" class="absolute right-0 top-0 p-2">
      <span
        class="hover:bg-foreground/5 cursor-pointer rounded-[6px] px-2 py-1 text-blue-500"
        @click="emit('copy', JSON.stringify(data))"
      >
        {{ $t('pages.common.copy') }}
      </span>
    </div>
  </div>
</template>

<style>
html[class='dark'] {
  .vjs-tree-node:hover {
    background-color: #333;
  }
}
</style>

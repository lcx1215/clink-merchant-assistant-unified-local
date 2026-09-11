<script setup lang="ts">
import { SkeletonButton } from 'ant-design-vue';

defineProps<{
  loading?: boolean;
}>();
</script>

<template>
  <slot v-if="!loading"></slot>
  <div v-else class="flex items-center">
    <SkeletonButton :active="true" size="small" :style="{ height: '32px' }" />
  </div>
</template>

<style scoped>
:deep(.ant-skeleton.ant-skeleton-element) {
  display: flex;
  align-items: center;
}
</style>

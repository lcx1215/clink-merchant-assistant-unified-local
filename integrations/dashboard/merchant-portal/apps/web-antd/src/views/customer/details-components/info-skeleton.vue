<script setup lang="ts">
import { Skeleton } from 'ant-design-vue';
</script>

<template>
  <div class="flex flex-col gap-10">
    <Skeleton active />
    <div class="flex gap-6">
      <div class="flex flex-1 flex-col gap-10">
        <Skeleton active />
        <Skeleton active />
      </div>
      <div class="w-[200px]">
        <Skeleton active />
      </div>
    </div>
  </div>
</template>

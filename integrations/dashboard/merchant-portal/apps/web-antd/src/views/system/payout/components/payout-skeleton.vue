<script setup lang="ts">
import { Skeleton } from 'ant-design-vue';
</script>

<template>
  <div class="mt-10 flex flex-col gap-10">
    <div class="flex w-full gap-10">
      <Skeleton v-for="item in 2" :key="item" active />
    </div>
    <div class="flex w-full">
      <Skeleton v-for="item in 1" :key="item" active />
    </div>
  </div>
</template>

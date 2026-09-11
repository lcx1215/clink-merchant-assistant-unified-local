<script setup lang="ts">
import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <Card size="small" :bordered="false">
    <div
      class="flex w-full flex-col gap-6 p-4 lg:flex-row lg:items-center lg:justify-center lg:gap-[44px]"
    >
      <div class="flex items-center gap-[14px]">
        <Skeleton.Avatar active :size="60" />
        <div class="flex flex-col gap-2">
          <SkeletonInput active size="small" style="width: 140px" />
          <SkeletonInput active size="small" style="width: 220px" />
        </div>
      </div>

      <div
        class="flex flex-1 flex-col gap-4 md:flex-row md:flex-wrap md:items-center md:gap-[34px]"
      >
        <div
          v-for="item in 2"
          :key="item"
          class="flex min-w-[220px] flex-1 flex-col gap-3"
        >
          <SkeletonInput active size="small" style="width: 96px" />
          <SkeletonInput active size="small" style="width: 180px" />
        </div>
      </div>
    </div>
  </Card>

  <Card size="small" :bordered="false" class="flex-1 overflow-hidden">
    <div class="bg-background rounded-[var(--radius)] px-[16px] py-3">
      <div class="mb-6 flex flex-wrap gap-6 border-b pb-3">
        <SkeletonButton
          v-for="item in 3"
          :key="item"
          active
          size="small"
          style="width: 84px"
        />
      </div>
      <div class="flex max-w-[680px] flex-col gap-5">
        <div v-for="item in 4" :key="item" class="flex flex-col gap-2">
          <SkeletonInput active size="small" style="width: 120px" />
          <Skeleton active :title="false" :paragraph="{ rows: 1 }" />
        </div>
      </div>
    </div>
  </Card>
</template>

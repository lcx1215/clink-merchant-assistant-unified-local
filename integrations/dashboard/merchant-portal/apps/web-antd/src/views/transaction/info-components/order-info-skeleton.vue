<script setup lang="ts">
import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <div class="flex flex-col">
    <!-- 顶部头部区域 -->
    <Card :bordered="false" size="small" class="my-8">
      <div class="flex items-center justify-between">
        <div class="flex items-end gap-4">
          <Skeleton.Avatar :size="48" shape="square" active />
          <div class="flex flex-col gap-2">
            <SkeletonButton active size="small" style="width: 80px" />
            <SkeletonInput active size="large" style="width: 200px" />
          </div>
          <SkeletonInput active size="small" style="width: 260px" />
        </div>
        <SkeletonButton active style="width: 100px" />
      </div>
    </Card>

    <!-- 左右双栏 -->
    <div class="flex gap-8">
      <!-- 左栏 -->
      <div class="flex flex-1 flex-col gap-8">
        <Card
          v-for="item in 5"
          :key="item"
          :bordered="false"
          size="small"
          class="p-2"
        >
          <Skeleton active :paragraph="{ rows: item === 5 ? 6 : 3 }" />
        </Card>
      </div>

      <!-- 右栏 -->
      <div class="flex w-[300px] flex-col gap-[24px]">
        <Card
          v-for="item in 3"
          :key="item"
          :bordered="false"
          size="small"
          class="p-2"
        >
          <Skeleton active :paragraph="{ rows: 4 }" />
        </Card>
      </div>
    </div>
  </div>
</template>

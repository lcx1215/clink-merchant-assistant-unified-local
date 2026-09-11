<script setup lang="ts">
import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <div class="flex flex-col">
    <Card size="small">
      <div class="flex items-center justify-between">
        <div class="flex items-center gap-3">
          <Skeleton.Avatar :size="22" active />
          <div class="flex flex-col gap-2">
            <SkeletonInput active size="small" style="width: 180px" />
            <SkeletonInput active size="small" style="width: 240px" />
          </div>
        </div>
        <div class="flex items-center gap-2">
          <SkeletonButton active size="small" style="width: 64px" />
          <SkeletonButton active size="small" style="width: 72px" />
        </div>
      </div>
    </Card>

    <div class="mt-8 flex gap-10">
      <div class="flex flex-1 flex-col gap-6">
        <div v-for="item in 3" :key="item" class="flex flex-col gap-2">
          <SkeletonInput active size="small" style="width: 160px" />
          <Card :bordered="false" size="small">
            <Skeleton
              active
              :title="false"
              :paragraph="{ rows: item === 2 ? 4 : 5 }"
            />
          </Card>
        </div>
      </div>

      <div class="flex w-[300px] flex-col gap-6">
        <div v-for="item in 2" :key="item" class="flex flex-col gap-2">
          <SkeletonInput active size="small" style="width: 120px" />
          <Card :bordered="false" size="small">
            <Skeleton active :title="false" :paragraph="{ rows: 5 }" />
          </Card>
        </div>
      </div>
    </div>
  </div>
</template>

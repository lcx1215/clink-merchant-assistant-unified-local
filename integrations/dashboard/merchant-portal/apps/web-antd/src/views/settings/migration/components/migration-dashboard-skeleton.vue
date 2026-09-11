<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <div :class="cn('container flex flex-col gap-5 py-5')">
    <Card size="small" :bordered="false">
      <div :class="cn('flex flex-wrap items-center justify-between gap-4')">
        <div :class="cn('flex min-w-0 flex-1 items-center gap-3')">
          <SkeletonInput
            active
            size="large"
            :class="cn('shrink-0')"
            style="width: 96px"
          />
        </div>
        <SkeletonButton
          active
          size="default"
          :class="cn('shrink-0')"
          style="width: 116px"
        />
      </div>
    </Card>

    <div :class="cn('grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4')">
      <Card v-for="item in 4" :key="item" size="small" :bordered="false">
        <div :class="cn('flex items-center justify-between gap-4')">
          <Skeleton
            active
            :class="cn('min-w-0 flex-1')"
            :title="false"
            :paragraph="{ rows: 2 }"
          />
          <Skeleton.Avatar :size="32" :class="cn('shrink-0')" active />
        </div>
      </Card>
    </div>

    <div :class="cn('rounded-[6px] border bg-white p-4')">
      <div :class="cn('mb-4 flex flex-col gap-2 border-b pb-4')">
        <SkeletonInput active size="small" style="width: 180px" />
        <SkeletonInput active size="small" style="width: 320px" />
      </div>

      <Skeleton active :paragraph="{ rows: 8 }" />
    </div>
  </div>
</template>

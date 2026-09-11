<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <div :class="cn('relative flex flex-col p-4')">
    <Card size="small">
      <div :class="cn('flex items-center justify-between gap-4', 'px-2')">
        <div :class="cn('flex min-w-0 flex-1 items-center gap-4')">
          <Skeleton.Avatar active shape="square" :size="50" />

          <div :class="cn('flex min-w-0 flex-col gap-2')">
            <div :class="cn('flex items-center gap-2')">
              <SkeletonInput active size="small" style="width: 180px" />
              <SkeletonButton active size="small" style="width: 56px" />
              <SkeletonButton active size="small" style="width: 72px" />
            </div>
            <SkeletonInput active size="small" style="width: 92px" />
          </div>
        </div>

        <div :class="cn('flex flex-1 justify-end')">
          <SkeletonButton active size="small" style="width: 32px" />
        </div>
      </div>
    </Card>

    <div :class="cn('mt-4 flex gap-[48px]')">
      <div :class="cn('flex min-w-0 flex-1 flex-col gap-2')">
        <div :class="cn('flex items-center justify-between')">
          <SkeletonInput active size="small" style="width: 72px" />
          <SkeletonButton active size="small" style="width: 32px" />
        </div>

        <Card :bordered="false" size="small">
          <Skeleton active :title="false" :paragraph="{ rows: 8 }" />
        </Card>
      </div>

      <div :class="cn('flex w-[260px] shrink-0 flex-col gap-2')">
        <SkeletonInput active size="small" style="width: 72px" />

        <Card :bordered="false" size="small">
          <div :class="cn('flex flex-col gap-4')">
            <div
              v-for="item in 5"
              :key="item"
              :class="cn('flex flex-col gap-2')"
            >
              <SkeletonInput active size="small" style="width: 96px" />
              <SkeletonInput active size="small" style="width: 180px" />
            </div>
          </div>
        </Card>
      </div>
    </div>
  </div>
</template>

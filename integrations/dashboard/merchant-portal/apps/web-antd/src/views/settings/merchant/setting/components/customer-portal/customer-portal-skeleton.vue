<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card, SkeletonButton, SkeletonInput } from 'ant-design-vue';

const formRows = [
  ['128px', '100%'],
  ['112px', '100%'],
  ['132px', '100%'],
  ['124px', '100%'],
] as const;

function skeletonWidth(width: string) {
  return { maxWidth: '100%', width };
}
</script>

<template>
  <div :class="cn('container flex flex-col')">
    <Card>
      <div :class="cn('flex flex-col gap-2')">
        <div :class="cn('flex flex-col gap-2')">
          <div :class="cn('flex items-center gap-2')">
            <SkeletonButton active size="small" :style="skeletonWidth('22px')" />
            <SkeletonInput
              active
              size="small"
              :style="skeletonWidth('136px')"
            />
          </div>
          <SkeletonInput
            active
            size="small"
            :style="skeletonWidth('320px')"
          />
        </div>

        <div :class="cn('mt-2')">
          <SkeletonInput active :style="skeletonWidth('100%')" />
        </div>
      </div>
    </Card>

    <Card class="mt-4">
      <div :class="cn('flex flex-col gap-2')">
        <SkeletonInput active size="small" :style="skeletonWidth('180px')" />
        <SkeletonInput active size="small" :style="skeletonWidth('360px')" />
      </div>

      <div :class="cn('mt-4 grid grid-cols-1 gap-x-6 gap-y-5 md:grid-cols-2')">
        <div
          v-for="([labelWidth, inputWidth], index) in formRows"
          :key="index"
          :class="cn('flex min-w-0 flex-col gap-2')"
        >
          <SkeletonInput
            active
            size="small"
            :style="skeletonWidth(labelWidth)"
          />
          <SkeletonInput active :style="skeletonWidth(inputWidth)" />
        </div>

        <div
          v-for="item in 2"
          :key="`switch-${item}`"
          :class="cn('flex min-w-0 flex-col gap-2 md:col-span-2')"
        >
          <SkeletonInput active size="small" :style="skeletonWidth('240px')" />
          <SkeletonInput active size="small" :style="skeletonWidth('420px')" />
          <SkeletonButton active size="small" :style="skeletonWidth('44px')" />
        </div>
      </div>
    </Card>

    <div :class="cn('mt-4 flex justify-end')">
      <SkeletonButton active :style="skeletonWidth('72px')" />
    </div>
  </div>
</template>

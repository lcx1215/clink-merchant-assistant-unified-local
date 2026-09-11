<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';
</script>

<template>
  <div :class="cn('container relative mb-[120px] box-border flex flex-col')">
    <Card size="small" class="mt-6" :bordered="false">
      <div
        :class="cn('flex items-center justify-between gap-5', 'border-b pb-4')"
      >
        <div :class="cn('flex items-center gap-3')">
          <SkeletonInput active size="large" style="width: 220px" />
          <SkeletonButton active size="small" style="width: 64px" />
        </div>

        <div :class="cn('flex items-center gap-2')">
          <SkeletonButton active size="small" style="width: 86px" />
          <SkeletonButton active size="small" style="width: 72px" />
        </div>
      </div>

      <div :class="cn('flex flex-wrap pt-4')">
        <template v-for="item in 3" :key="item">
          <div :class="cn('flex flex-col gap-2')">
            <SkeletonInput active size="small" style="width: 72px" />
            <SkeletonInput
              active
              size="small"
              :style="{ width: item === 1 ? '180px' : '140px' }"
            />
          </div>

          <div
            v-if="item < 3"
            :class="cn('mx-5 my-[4px] w-[1px] bg-[#e5e5e5]')"
          ></div>
        </template>
      </div>
    </Card>

    <div :class="cn('mt-5 flex flex-col gap-4')">
      <Card
        v-for="item in 4"
        :key="item"
        size="small"
        :bordered="false"
      >
        <div :class="cn('flex flex-col')">
          <div
            :class="
              cn(
                'flex items-center justify-between gap-4',
                'border-b pb-[12px] pt-[12px]',
              )
            "
          >
            <SkeletonInput active size="small" style="width: 160px" />
            <SkeletonButton
              v-if="item === 3"
              active
              size="small"
              style="width: 32px"
            />
          </div>

          <div :class="cn('py-4')">
            <div v-if="item === 1" :class="cn('grid grid-cols-2 gap-4')">
              <div
                v-for="row in 8"
                :key="row"
                :class="cn('flex items-center gap-4')"
              >
                <SkeletonInput active size="small" style="width: 120px" />
                <SkeletonInput active size="small" style="width: 180px" />
              </div>
            </div>

            <div
              v-else-if="item === 3"
              :class="cn('flex flex-col gap-3')"
            >
              <div
                v-for="row in 5"
                :key="row"
                :class="cn('grid grid-cols-[1.2fr_1.4fr_1fr_1fr] gap-4')"
              >
                <SkeletonInput active size="small" style="width: 80%" />
                <SkeletonInput active size="small" style="width: 90%" />
                <SkeletonInput active size="small" style="width: 70%" />
                <SkeletonInput active size="small" style="width: 64px" />
              </div>
            </div>

            <Skeleton
              v-else
              active
              :title="false"
              :paragraph="{ rows: item === 2 ? 5 : 3 }"
            />
          </div>
        </div>
      </Card>
    </div>
  </div>
</template>

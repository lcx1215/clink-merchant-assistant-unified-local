<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card, Skeleton, SkeletonButton, SkeletonInput } from 'ant-design-vue';

const generalRows: [string, string][] = [
  ['168px', '220px'],
  ['168px', '190px'],
  ['168px', '260px'],
  ['168px', '320px'],
  ['168px', '180px'],
  ['168px', '240px'],
  ['168px', '360px'],
  ['168px', '210px'],
];

const contactRows: [string, string][] = [
  ['168px', '240px'],
  ['168px', '180px'],
  ['168px', '160px'],
];

const fileCards = [
  ['190px', true],
  ['150px', false],
  ['220px', true],
  ['170px', false],
] as const;

const alertRows = ['240px', '220px'];

function skeletonWidth(width: string) {
  return { maxWidth: '100%', width };
}
</script>

<template>
  <div :class="cn('mb-10 mt-6 flex flex-col gap-6')">
    <section :class="cn('flex flex-col gap-2')">
      <SkeletonInput active size="small" style="width: 112px" />

      <Card :bordered="false" size="small">
        <div
          :class="
            cn(
              'grid grid-cols-1 gap-x-8 gap-y-5 py-2',
              'md:grid-cols-2 xl:grid-cols-3',
            )
          "
        >
          <div
            v-for="([labelWidth, valueWidth], index) in generalRows"
            :key="index"
            :class="
              cn(
                'flex min-w-0 flex-col items-start gap-2',
                'sm:flex-row sm:items-center sm:gap-4',
              )
            "
          >
            <SkeletonInput
              active
              size="small"
              :style="skeletonWidth(labelWidth)"
            />
            <SkeletonInput
              active
              size="small"
              :style="skeletonWidth(valueWidth)"
            />
          </div>
        </div>
      </Card>
    </section>

    <section :class="cn('flex flex-col gap-2')">
      <SkeletonInput active size="small" style="width: 96px" />

      <Card :bordered="false" size="small">
        <div
          :class="
            cn(
              'grid grid-cols-1 gap-x-8 gap-y-5 py-2',
              'md:grid-cols-2 xl:grid-cols-3',
            )
          "
        >
          <div
            v-for="([labelWidth, valueWidth], index) in contactRows"
            :key="index"
            :class="
              cn(
                'flex min-w-0 flex-col items-start gap-2',
                'sm:flex-row sm:items-center sm:gap-4',
              )
            "
          >
            <SkeletonInput
              active
              size="small"
              :style="skeletonWidth(labelWidth)"
            />
            <SkeletonInput
              active
              size="small"
              :style="skeletonWidth(valueWidth)"
            />
          </div>
        </div>
      </Card>
    </section>

    <section :class="cn('flex flex-col gap-2')">
      <div :class="cn('flex items-center justify-between gap-4')">
        <SkeletonInput active size="small" style="width: 88px" />
        <SkeletonButton active size="small" style="width: 72px" />
      </div>

      <div :class="cn('flex flex-col gap-5 xl:flex-row')">
        <Card :bordered="false" class="min-w-0 flex-1" size="small">
          <div
            :class="
              cn('grid grid-cols-1 gap-2 rounded-[6px]', 'lg:grid-cols-2')
            "
          >
            <div
              v-for="([titleWidth, required], index) in fileCards"
              :key="index"
              :class="cn('min-w-0 overflow-hidden p-5')"
            >
              <div :class="cn('mb-4 flex items-center gap-2')">
                <SkeletonInput
                  active
                  size="small"
                  :style="skeletonWidth(titleWidth)"
                />
                <SkeletonButton
                  v-if="required"
                  active
                  size="small"
                  style="width: 58px"
                />
              </div>

              <div
                :class="
                  cn(
                    'border-border flex min-h-[96px] items-center gap-4 rounded-md border border-dashed px-4',
                  )
                "
              >
                <Skeleton.Avatar active shape="square" :size="46" />
                <div :class="cn('flex min-w-0 flex-1 flex-col gap-2')">
                  <SkeletonInput active size="small" style="width: 72%" />
                  <SkeletonInput active size="small" style="width: 48%" />
                </div>
                <SkeletonButton active size="small" style="width: 32px" />
              </div>
            </div>
          </div>
        </Card>

        <aside :class="cn('flex w-full flex-col gap-5 xl:max-w-[300px]')">
          <div
            v-for="(width, index) in alertRows"
            :key="index"
            :class="
              cn(
                'bg-primary/5 flex min-h-[84px] items-start gap-3 rounded-md p-4',
              )
            "
          >
            <Skeleton.Avatar active :size="18" />
            <div :class="cn('flex min-w-0 flex-1 flex-col gap-2')">
              <SkeletonInput
                active
                size="small"
                :style="skeletonWidth(width)"
              />
              <SkeletonInput active size="small" style="width: 78%" />
            </div>
          </div>
        </aside>
      </div>
    </section>
  </div>
</template>

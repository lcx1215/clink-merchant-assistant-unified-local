<script setup lang="ts">
import type { PayoutTimeLine } from '#/api/payout/model';

import { cn } from '@vben/utils';

import { CheckOutlined, CloseOutlined } from '@ant-design/icons-vue';
import { Empty, Timeline, TimelineItem } from 'ant-design-vue';

defineProps<{ timeline: PayoutTimeLine[] }>();

defineEmits<{ info: [PayoutTimeLine] }>();

// const operatorTypeOptions = [
//   {
//     label: '平台用户',
//     value: $t('balance.userType.platform'),
//     color: 'blue',
//   },
//   {
//     label: '系统用户',
//     value: $t('balance.userType.system'),
//     color: 'green',
//   },
// ];

// function toUserType(type: string) {
//   return operatorTypeOptions.find((item) => item.value === type);
// }

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>

<template>
  <div>
    <Timeline v-if="timeline.length > 0">
      <TimelineItem v-for="(item, index) in timeline" :key="index">
        <div class="flex gap-4">
          <div
            :class="
              cn('flex size-[32px] items-center justify-center rounded-full', {
                'bg-green-500': item.requestResult,
                'bg-red-500': !item.requestResult,
              })
            "
          >
            <CheckOutlined class="text-white" v-if="item.requestResult" />
            <CloseOutlined class="text-white" v-else />
          </div>

          <div class="mb-6 flex flex-1 justify-between gap-10">
            <div class="flex flex-col gap-2">
              <span class="text-[14px] font-semibold">{{ item.title }}</span>
              <span class="text-black/60">{{ item.subTitle }}</span>
              <!-- <div class="flex justify-between gap-10 text-[#414552]">
            <div>
              <span class="font-semibold">{{ item.operatorName }}</span>
              {{ item.title }}
            </div>
            <a-button type="link" @click="emit('info', item)">
              {{ $t('pages.common.details') }}
            </a-button>
          </div> -->

              <div class="flex items-center gap-2">
                <span>
                  {{ $t('balance.operatorBy', { name: item.operatorName }) }}
                </span>
                <!-- <Tag
                v-if="toUserType(item.operatorType)"
                :color="toUserType(item.operatorType)?.color"
              >
                {{ toUserType(item.operatorType)?.label }}
              </Tag> -->
              </div>
            </div>

            <span class="text-[12px] text-[#687385]">
              {{ item.operateTime }}
            </span>
          </div>
        </div>
      </TimelineItem>
    </Timeline>
    <Empty :image="simpleImage" v-else />
  </div>
</template>

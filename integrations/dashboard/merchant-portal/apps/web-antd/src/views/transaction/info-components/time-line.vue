<script setup lang="ts">
import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';

import { Card, Empty, Spin, Timeline, TimelineItem } from 'ant-design-vue';

import { timelineLog } from '#/api/log';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';

import { useLoadmore } from '../hooks/use-loadmore';
import { ROTATION_DELAY, ROTATION_MAX_TIME } from './common';

const props = defineProps<{
  orderId: string;
}>();

// const columns: ColumnsType = [
//   { dataIndex: 'timelineRemark', title: $t('transaction.timeline.type') },
//   { dataIndex: 'timelineTime', title: $t('transaction.timeline.createTime') },
// ];

const DEFAULT_PAGE_SIZE = 5;

const { isEnd, loadMore, loading, dataSource, init, reset } = useLoadmore({
  resourceId: props.orderId,
  api: timelineLog,
  pageSize: DEFAULT_PAGE_SIZE,
  endProp: 'timelineTime',
});

// 存放第一条数据 最新时间
const newestTime = ref<string>('');
onMounted(async () => {
  const resp = await init();
  // 设置最新一条的时间
  if (resp && resp.length > 0) {
    newestTime.value = resp[0]!.timelineTime;
    console.log('第一次获取', newestTime.value);
  }
});

/**
 * 轮训 获取最新数据
 */
async function rotation() {
  // 重置
  reset();
  // 设置loading
  loading.value = true;

  // 当前轮询次数
  let count = 0;

  let currentNewestTime = '';
  do {
    // 等待sleep
    await new Promise((resolve) => setTimeout(resolve, ROTATION_DELAY));
    const resp = await init();
    if (resp && resp.length > 0) {
      currentNewestTime = resp[0]!.timelineTime;
    }
    console.log('第一次', newestTime.value);
    console.log('当前', currentNewestTime);
    // init会结束loading 这里手动置为true
    loading.value = true;
    count += 1;
    // 不等于时 说明已经获取到最新数据
  } while (currentNewestTime === newestTime.value && count < ROTATION_MAX_TIME);
  // 设置为当前
  newestTime.value = currentNewestTime;
  // 结束 取消loading
  loading.value = false;
}

// const handleScroll = debounce(async (e: Event) => {
//   if (!e.target) {
//     return;
//   }
//   // e.target.scrollTop 是元素顶部到当前可视区域顶部的距离，即已滚动的高度。
//   // e.target.clientHeight 是元素的可视高度。
//   // e.target.scrollHeight 是元素的总高度。
//   const { scrollTop, clientHeight, scrollHeight } = e.target as HTMLElement;
//   // 判断是否滚动到底部
//   const isBottom = scrollTop + clientHeight >= scrollHeight;

//   // 滚动到底部且没有加载完成
//   if (isBottom && !isEnd.value) {
//     loadMore();
//   }
// }, 200);

defineExpose({ rotation });

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.timeline.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div class="px-1">
        <Spin :spinning="loading">
          <div class="flex flex-col overflow-y-auto">
            <template v-if="dataSource.length > 0">
              <Timeline class="pt-4" :pending="!isEnd">
                <TimelineItem
                  v-for="item in dataSource"
                  :key="item.timelineTime"
                >
                  <div class="flex flex-col gap-1">
                    <span class="text-[#414552]">
                      {{ item.timelineRemark }}
                    </span>
                    <span class="text-[12px] text-[#687385]">
                      <LocalTimeTooltip :value="item.timelineTime" />
                    </span>
                  </div>
                </TimelineItem>
              </Timeline>
              <a-button
                v-if="!isEnd"
                class="mt-3 w-fit"
                @click="loadMore"
                :disabled="loading"
              >
                {{ $t('pages.common.loadMore') }}
              </a-button>
              <!-- 大于DEFAULT_PAGE_SIZE才显示`没有更多`的文案 -->
              <span
                v-if="isEnd && dataSource.length >= DEFAULT_PAGE_SIZE"
                class="mb-4 text-left text-[14px]"
              >
                {{ $t('pages.common.loadEnd') }}
              </span>
            </template>
            <Empty v-else class="m-auto mt-[36px]" :image="simpleImage" />
          </div>
        </Spin>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-divider-inner-text) {
  font-size: 14px;
  font-weight: 400;
}
</style>

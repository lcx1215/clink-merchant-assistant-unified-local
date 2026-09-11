<script setup lang="ts">
import type { LogFusion } from '#/api/log/model';

import { onMounted, ref } from 'vue';

import { useAccess } from '@vben/access';
import { cn } from '@vben/utils';

import {
  Card,
  Divider,
  Empty,
  Spin,
  Timeline,
  TimelineItem,
} from 'ant-design-vue';

import { logFusionSubscriptionList } from '#/api/log';
import { SectionTitle } from '#/components/common';
import { useLoadmore } from '#/views/transaction/hooks/use-loadmore';
import {
  ROTATION_DELAY,
  ROTATION_MAX_TIME,
} from '#/views/transaction/info-components/common';
import EventInfo from '#/views/transaction/info-components/event-info.vue';

const props = defineProps<{ subscriptionId: string }>();

const { loadMore, isEnd, dataSource, loading, init, reset } = useLoadmore({
  resourceId: props.subscriptionId,
  api: logFusionSubscriptionList,
  pageSize: 5,
  endProp: 'activityTime',
});

// 存放第一条数据 最新时间
const newestTime = ref<string>('');
onMounted(async () => {
  const resp = await init();
  // 设置最新一条的时间
  if (resp && resp.length > 0) {
    newestTime.value = resp[0]!.activityTime;
    // 默认选中第一个log
    currentLog.value = resp[0]!;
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
      currentNewestTime = resp[0]!.activityTime;
      // 默认选中第一个log
      currentLog.value = resp[0]!;
    }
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

defineExpose({ rotation });

const { hasAccessByCodes } = useAccess();
const currentLog = ref<LogFusion>();
async function handleDetails(record: LogFusion) {
  if (!hasAccessByCodes(['logFusion:log:query'])) {
    return;
  }
  currentLog.value = record;
  // drawerApi.setData({ record }).open();
}

// 重推 webhook 后，延迟拉取一次列表，并按 activityId 还原选中项
async function handleResendRefresh() {
  const keepId = currentLog.value?.activityId;
  // 立即进入 loading：给出反馈并遮罩面板，避免刷新期间重复点击重推
  loading.value = true;
  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    const resp = await init();
    if (!resp || resp.length === 0) {
      currentLog.value = undefined;
      return;
    }
    const found = keepId
      ? resp.find((item) => item.activityId === keepId)
      : undefined;
    // 找到才切换；找不到（如该事件在后续分页）则保持当前选中，避免跳到其它事件
    if (found) {
      currentLog.value = found;
    }
  } finally {
    loading.value = false;
  }
}

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.event.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <Spin :spinning="loading">
        <div class="flex min-h-[700px] flex-col xl:flex-row">
          <div
            class="max-h-[700px] w-[330px] shrink-0 self-start overflow-y-auto"
          >
            <Timeline class="mt-[12px]" :pending="!isEnd">
              <TimelineItem
                v-for="item in dataSource"
                :key="item.activityId"
                @click="handleDetails(item)"
              >
                <div
                  :class="
                    cn(
                      'flex flex-col gap-1',
                      'cursor-pointer',
                      'rounded-[4px] border p-4',
                      'mr-[32px]',
                      {
                        'border-primary shadow-md':
                          item.activityId === currentLog?.activityId,
                      },
                    )
                  "
                >
                  <span class="break-all text-[#414552]">
                    {{ item.activityRequestUrl }}
                  </span>
                  <span class="text-[12px] text-[#687385]">
                    {{ item.activityTime }}
                  </span>
                </div>
              </TimelineItem>
            </Timeline>
            <Empty
              v-if="dataSource.length === 0"
              class="mt-5"
              :image="simpleImage"
            />
            <a-button
              v-if="!isEnd"
              class="mt-3 w-fit"
              @click="loadMore"
              :disabled="loading"
              block
            >
              {{ $t('pages.common.loadMore') }}
            </a-button>
            <Divider v-else> {{ $t('pages.common.loadEnd') }} </Divider>
          </div>
          <div class="min-w-0 flex-1">
            <EventInfo :record="currentLog" @refresh="handleResendRefresh" />
          </div>
        </div>
      </Spin>
    </Card>
    <!-- <template v-if="dataSource.length > 0"> </template> -->
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-divider-inner-text) {
  font-size: 14px;
}
</style>

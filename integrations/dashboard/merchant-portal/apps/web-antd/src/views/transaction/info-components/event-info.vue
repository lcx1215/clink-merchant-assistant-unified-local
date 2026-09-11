<script setup lang="ts">
import type {
  EventLogDetail,
  LogFusion,
  LogFusionDetail,
  WebhookDelivery,
} from '#/api/log/model';

import { nextTick, ref, useTemplateRef, watch } from 'vue';

import { JsonPreview } from '@vben/common-ui';

import { Spin } from 'ant-design-vue';

import { getEventInfo, getLogInfo } from '#/api/log';
import { LocalTimeTooltip } from '#/components/common';
import DescriptionItem from '#/components/events/description-item.vue';

import { useCopy } from './hooks';
import WebhookDeliveries from './webhook-deliveries.vue';

const props = defineProps<{ record?: LogFusion }>();
const emit = defineEmits<{ refresh: [] }>();

const log = ref<
  | { data: EventLogDetail; type: 'event' }
  | { data: LogFusionDetail; type: 'operate' }
>();
// 与 log 同步更新，避免切换事件时投递记录与详情/event-id 不一致
const deliveries = ref<WebhookDelivery[]>([]);
const loading = ref(false);

const containerRef = useTemplateRef<HTMLDivElement>('containerRef');
watch(
  () => props.record,
  async (value) => {
    if (!value) {
      return;
    }
    loading.value = true;
    const { activityId, activityType } = value;

    // 其实可以只用if接口  这样写逻辑更清晰
    if (activityType === 'operate') {
      const resp = await getLogInfo(activityId);
      log.value = {
        type: activityType,
        data: resp,
      };
      deliveries.value = [];
    }
    if (activityType === 'event') {
      const resp = await getEventInfo(activityId);
      log.value = {
        type: activityType,
        data: resp,
      };
      deliveries.value = value.deliveries ?? [];
    }

    loading.value = false;
    await nextTick();
    // 滚动到顶部 smooth
    containerRef.value?.scrollTo({ top: 0, behavior: 'smooth' });
  },
);

function parseJson(json: string) {
  if (typeof json !== 'object' && typeof json !== 'string') {
    return json;
  }
  if (typeof json === 'object') {
    return json;
  }
  try {
    const obj = JSON.parse(json);
    // 基本数据类型可以被转为json
    if (typeof obj !== 'object') {
      return obj;
    }
    return obj;
  } catch {
    return json;
  }
}

const { copyText } = useCopy();
</script>

<template>
  <div
    ref="containerRef"
    class="h-full"
    :class="[log.type === 'operate' && 'overflow-y-auto border']"
    v-if="log"
  >
    <Spin :spinning="loading" wrapper-class-name="h-full">
      <!-- 常规日志 取字段展示 -->
      <template v-if="log.type === 'operate'">
        <DescriptionItem label="ID" :value="log.data.activityId" />
        <DescriptionItem
          :label="$t('component.event.httpMethod')"
          :value="log.data.activityHttpMethod"
        />
        <DescriptionItem
          :label="$t('component.event.httpCode')"
          :value="log.data.activityStatusCode"
        />
        <DescriptionItem :label="$t('component.event.createTime')">
          <template #content>
            <LocalTimeTooltip :value="log.data.activityTime" />
          </template>
        </DescriptionItem>
        <DescriptionItem
          :label="$t('component.event.opName')"
          :value="log.data.activityOpName || '-'"
        />
        <DescriptionItem
          :label="$t('component.event.ipAddress')"
          :value="log.data.ipAddress || '-'"
        />
        <DescriptionItem
          :label="$t('component.event.userAgent')"
          :value="log.data.userAgent || '-'"
        />
        <DescriptionItem :label="$t('component.event.requestParam')">
          <template #content>
            <JsonPreview
              :data="parseJson(log.data.requestParams)"
              @copy="copyText"
            />
          </template>
        </DescriptionItem>
        <DescriptionItem :label="$t('component.event.responseBody')">
          <template #content>
            <!-- <component :is="renderJsonPreview(log.responseBody)" /> -->
            <div class="rounded-lg">
              <JsonPreview
                :data="parseJson(log.data.responseBody)"
                @copy="copyText"
              />
            </div>
          </template>
        </DescriptionItem>
      </template>

      <!-- event 取整个object json展示 -->
      <template v-if="log.type === 'event'">
        <div class="flex flex-col gap-4">
          <div class="max-h-[360px] overflow-y-auto rounded-lg border bg-white">
            <JsonPreview :data="log.data" @copy="copyText" />
          </div>
          <WebhookDeliveries
            :deliveries="deliveries"
            :event-id="log.data.id"
            @refresh="emit('refresh')"
          />
        </div>
      </template>
    </Spin>
  </div>
</template>

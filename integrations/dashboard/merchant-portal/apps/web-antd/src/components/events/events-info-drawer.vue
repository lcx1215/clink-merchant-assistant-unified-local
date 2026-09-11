<script setup lang="ts">
import type { LogFusion, LogFusionDetail } from '#/api/log/model';

import { ref } from 'vue';

import { JsonViewer, useVbenDrawer } from '@vben/common-ui';
import { $t } from '@vben/locales';

import { getActivityDetail } from '#/api/log';

import DescriptionItem from './description-item.vue';

const log = ref<LogFusionDetail>();
const [BasicDrawer, drawerApi] = useVbenDrawer({
  class: 'w-[600px]',
  title: $t('component.event.title'),
  footer: false,
  onOpenChange: async (isOpen) => {
    if (!isOpen) {
      return null;
    }
    drawerApi.drawerLoading(true);

    const { record } = drawerApi.getData() as { record: LogFusion };
    const { activityId, activityType } = record;
    log.value = await getActivityDetail(activityId, activityType);

    drawerApi.drawerLoading(false);
  },
  onClosed() {
    log.value = undefined;
  },
});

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
</script>
<template>
  <BasicDrawer>
    <template v-if="log">
      <DescriptionItem label="ID" :value="log.activityId" />
      <DescriptionItem
        :label="$t('component.event.httpMethod')"
        :value="log.activityHttpMethod"
      />
      <DescriptionItem
        :label="$t('component.event.httpCode')"
        :value="log.activityStatusCode"
      />
      <DescriptionItem
        :label="$t('component.event.createTime')"
        :value="log.activityTime"
      />
      <DescriptionItem
        :label="$t('component.event.opName')"
        :value="log.activityOpName || '-'"
      />
      <DescriptionItem
        :label="$t('component.event.ipAddress')"
        :value="log.ipAddress || '-'"
      />
      <DescriptionItem
        :label="$t('component.event.userAgent')"
        :value="log.userAgent || '-'"
      />
      <DescriptionItem :label="$t('component.event.requestParam')">
        <template #content>
          <!-- <component :is="renderJsonPreview(log.requestParams)" /> -->
          <JsonViewer
            :value="parseJson(log.requestParams)"
            :expand-depth="2"
            :show-double-quotes="true"
            copyable
          />
        </template>
      </DescriptionItem>
      <DescriptionItem :label="$t('component.event.responseBody')">
        <template #content>
          <!-- <component :is="renderJsonPreview(log.responseBody)" /> -->
          <div class="rounded-lg bg-[#ccc]">
            <JsonViewer
              :value="parseJson(log.responseBody)"
              :expand-depth="2"
              :show-double-quotes="true"
              copyable
            />
          </div>
        </template>
      </DescriptionItem>
    </template>
  </BasicDrawer>
</template>

<style scoped lang="scss">
:deep(.jv-code) {
  background-color: #fbfbfb;
  border-radius: 8px;

  .jv-string,
  .jv-number {
    color: #3ab54a;
  }
}
</style>

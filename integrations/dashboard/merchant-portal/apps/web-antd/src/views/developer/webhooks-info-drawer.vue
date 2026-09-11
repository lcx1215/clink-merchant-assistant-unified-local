<script setup lang="ts">
import type { Webhook } from '#/api/portal/webhook/model';

import { computed, ref } from 'vue';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';

import { DescriptionItem, LocalTimeTooltip } from '#/components/common';
import { OptionsTag } from '#/components/table';
import { getDictOptions } from '#/utils/dict';

import { webhookStatusOptions } from './data';

const current = ref<null | Webhook>(null);
const [BasicDrawer, drawerApi] = useVbenDrawer({
  title: $t('developer.webhookInfo'),
  footer: false,
  onClosed() {
    current.value = null;
  },
  onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    const { webhookInfo } = drawerApi.getData() as { webhookInfo: Webhook };
    current.value = webhookInfo;
  },
});

const webhookEventType = getDictOptions(DictEnum.clink_webhook);
const eventType = computed(() => {
  if (!current.value) {
    return [];
  }
  if (!current.value.eventType) {
    return [];
  }
  const events = current.value.eventType.split(',');
  return events.map(
    (event) =>
      webhookEventType.find((item) => item.value === event)?.label ?? event,
  );
});
</script>

<template>
  <BasicDrawer>
    <div v-if="current">
      <DescriptionItem label="Endpoint" :value="current.endpoint" />
      <DescriptionItem :label="$t('developer.createTime')">
        <template #content>
          <LocalTimeTooltip :value="current.createTime" />
        </template>
      </DescriptionItem>
      <DescriptionItem :label="$t('developer.updateTime')">
        <template #content>
          <LocalTimeTooltip :value="current.updateTime ?? '-'" />
        </template>
      </DescriptionItem>
      <DescriptionItem :label="$t('developer.eventType')">
        <template #content>
          <div class="flex flex-wrap gap-2">
            <Tag v-for="item in eventType" :key="item">{{ item }}</Tag>
          </div>
        </template>
      </DescriptionItem>
      <DescriptionItem
        :label="$t('developer.remark')"
        :value="current.remark ?? '-'"
      />
      <DescriptionItem :label="$t('pages.common.status')">
        <template #content>
          <OptionsTag
            :options="webhookStatusOptions()"
            :value="current.status"
          />
        </template>
      </DescriptionItem>
    </div>
  </BasicDrawer>
</template>

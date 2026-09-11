<script setup lang="ts">
import type { WebhookDelivery } from '#/api/log/model';

import { computed, ref, watch } from 'vue';

import { $t } from '@vben/locales';

import { Button, Empty, message, TabPane, Tabs } from 'ant-design-vue';

import { resendWebhookEvent } from '#/api/log';
import DescriptionItem from '#/components/events/description-item.vue';

import { useCopy } from './hooks';
import WebhookStatusBadge from './webhook-status-badge.vue';

const props = defineProps<{
  deliveries: WebhookDelivery[];
  eventId: string;
}>();

const emit = defineEmits<{ refresh: [] }>();

function formatBlock(
  value: null | Record<string, string> | string,
  empty: string,
): string {
  if (value === null || value === undefined) {
    return empty;
  }
  if (typeof value === 'string') {
    return value.trim() === '' ? empty : value;
  }
  return JSON.stringify(value, null, 2);
}

const { copyText } = useCopy();

const activeTab = ref<'all' | 'failed' | 'success'>('all');
const expandedId = ref<string>('');
const resendingId = ref<string>('');

// 切换事件后重置 tab 与展开状态
watch(
  () => props.eventId,
  () => {
    activeTab.value = 'all';
    expandedId.value = '';
  },
);

const successList = computed(() =>
  props.deliveries.filter((d) => d.statusCode < 400),
);
const failedList = computed(() =>
  props.deliveries.filter((d) => d.statusCode >= 400),
);
const filteredList = computed(() => {
  if (activeTab.value === 'success') return successList.value;
  if (activeTab.value === 'failed') return failedList.value;
  return props.deliveries;
});

function toggleExpand(id: string) {
  expandedId.value = expandedId.value === id ? '' : id;
}

async function submitResend(delivery: WebhookDelivery) {
  if (!props.eventId || resendingId.value) return;
  resendingId.value = delivery.id;
  try {
    await resendWebhookEvent(props.eventId, delivery.url);
    message.success($t('transaction.event.webhook.resendSuccess'));
    emit('refresh');
  } finally {
    resendingId.value = '';
  }
}
</script>

<template>
  <div class="webhook-deliveries overflow-hidden rounded-lg border bg-white">
    <div
      class="flex items-center justify-between border-b bg-[#fafbfc] px-3.5 py-2.5"
    >
      <h5 class="text-[13px] font-semibold">
        {{ $t('transaction.event.webhook.title') }}
      </h5>
    </div>

    <Tabs
      v-model:active-key="activeTab"
      class="webhook-tabs px-3.5"
      size="small"
    >
      <TabPane key="all">
        <template #tab>
          <span>
            {{ $t('transaction.event.webhook.tabAll') }}
            <span class="count">{{ deliveries.length }}</span>
          </span>
        </template>
      </TabPane>
      <TabPane key="success">
        <template #tab>
          <span>
            {{ $t('transaction.event.webhook.tabSuccess') }}
            <span class="count">{{ successList.length }}</span>
          </span>
        </template>
      </TabPane>
      <TabPane key="failed">
        <template #tab>
          <span>
            {{ $t('transaction.event.webhook.tabFailed') }}
            <span class="count">{{ failedList.length }}</span>
          </span>
        </template>
      </TabPane>
    </Tabs>

    <div>
      <Empty
        v-if="filteredList.length === 0"
        class="py-7"
        :description="$t('transaction.event.webhook.empty')"
      />
      <div
        v-for="d in filteredList"
        :key="d.id"
        class="delivery-item border-b last:border-b-0"
      >
        <div
          class="flex cursor-pointer items-center gap-3 px-3.5 py-2.5 hover:bg-[#fafbfc]"
          @click="toggleExpand(d.id)"
        >
          <svg
            class="shrink-0 text-[#8792a2] transition-transform"
            :class="[{ 'rotate-90': expandedId === d.id }]"
            width="10"
            height="10"
            viewBox="0 0 10 10"
          >
            <path
              d="M3 1.5l3 3.5-3 3.5"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
          <WebhookStatusBadge :code="d.statusCode" />
          <span
            class="flex-1 truncate font-mono text-[12px] text-[#0a1530]"
            :title="d.url"
          >
            {{ d.url }}
          </span>
          <span class="shrink-0 whitespace-nowrap text-[12px] text-[#8792a2]">
            {{ d.attemptedAt }}
          </span>
          <Button
            class="shrink-0"
            size="small"
            :loading="resendingId === d.id"
            :disabled="!eventId || (!!resendingId && resendingId !== d.id)"
            @click.stop="submitResend(d)"
          >
            <span v-if="resendingId !== d.id" class="mr-1">↻</span>
            {{
              resendingId === d.id
                ? $t('transaction.event.webhook.resending')
                : $t('transaction.event.webhook.resend')
            }}
          </Button>
        </div>

        <div
          v-if="expandedId === d.id"
          class="border-t bg-[#fafbfc] px-3 pb-3.5 pl-9 pt-1"
        >
          <div class="mt-3 grid grid-cols-2 gap-3 text-[12px] md:grid-cols-4">
            <div>
              <div
                class="text-[10.5px] font-semibold uppercase tracking-wider text-[#8792a2]"
              >
                {{ $t('transaction.event.webhook.httpStatus') }}
              </div>
              <div class="mt-0.5 font-mono text-[12px] text-[#0a1530]">
                {{ d.statusCode }} {{ d.statusText }}
              </div>
            </div>
            <div>
              <div
                class="text-[10.5px] font-semibold uppercase tracking-wider text-[#8792a2]"
              >
                {{ $t('transaction.event.webhook.duration') }}
              </div>
              <div class="mt-0.5 font-mono text-[12px] text-[#0a1530]">
                {{ d.durationMs == null ? '-' : `${d.durationMs} ms` }}
              </div>
            </div>
            <div>
              <div
                class="text-[10.5px] font-semibold uppercase tracking-wider text-[#8792a2]"
              >
                {{ $t('transaction.event.webhook.deliveryId') }}
              </div>
              <div
                class="mt-0.5 truncate font-mono text-[12px] text-[#0a1530]"
                :title="d.id"
              >
                {{ d.id }}
              </div>
            </div>
            <div>
              <div
                class="text-[10.5px] font-semibold uppercase tracking-wider text-[#8792a2]"
              >
                {{ $t('transaction.event.webhook.webhookKeyId') }}
              </div>
              <div
                class="mt-0.5 truncate font-mono text-[12px] text-[#0a1530]"
                :title="d.webhookKeyId"
              >
                {{ d.webhookKeyId || '-' }}
              </div>
            </div>
          </div>

          <DescriptionItem
            :label="$t('transaction.event.webhook.requestHeaders')"
          >
            <template #content>
              <div class="detail-block-wrap">
                <pre class="detail-block">{{
                  formatBlock(d.requestHeaders, '-')
                }}</pre>
                <span
                  class="detail-copy"
                  @click="copyText(formatBlock(d.requestHeaders, '-'))"
                >
                  {{ $t('pages.common.copy') }}
                </span>
              </div>
            </template>
          </DescriptionItem>
          <DescriptionItem
            :label="$t('transaction.event.webhook.responseHeaders')"
          >
            <template #content>
              <div class="detail-block-wrap">
                <pre class="detail-block">{{
                  formatBlock(d.responseHeaders, '-')
                }}</pre>
                <span
                  class="detail-copy"
                  @click="copyText(formatBlock(d.responseHeaders, '-'))"
                >
                  {{ $t('pages.common.copy') }}
                </span>
              </div>
            </template>
          </DescriptionItem>
          <DescriptionItem
            :label="$t('transaction.event.webhook.responseBody')"
          >
            <template #content>
              <div class="detail-block-wrap">
                <pre class="detail-block">{{
                  formatBlock(d.responseBody, '{}')
                }}</pre>
                <span
                  class="detail-copy"
                  @click="copyText(formatBlock(d.responseBody, '{}'))"
                >
                  {{ $t('pages.common.copy') }}
                </span>
              </div>
            </template>
          </DescriptionItem>
        </div>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
.count {
  display: inline-block;
  margin-left: 4px;
  font-size: 10.5px;
  font-weight: 600;
  line-height: 16px;
  color: #525f7f;
  background: #f1f3f7;
  border-radius: 8px;
}

:deep(.webhook-tabs .ant-tabs-nav) {
  margin-bottom: 0;
}

:deep(.ant-tabs-tab.ant-tabs-tab-active .count) {
  color: #1a56db;
  background: #ebeefd;
}

.detail-block-wrap {
  position: relative;
}

.detail-block {
  max-height: 240px;
  padding: 10px 12px;
  margin: 0;
  overflow: auto;
  font-family: 'SF Mono', Menlo, Consolas, 'Roboto Mono', monospace;
  font-size: 11.5px;
  line-height: 1.55;
  color: #d6e3ff;
  word-break: break-word;
  white-space: pre-wrap;
  background: #0a1530;
  border-radius: 4px;
}

.detail-copy {
  position: absolute;
  top: 6px;
  right: 8px;
  padding: 2px 8px;
  font-size: 12px;
  color: #93b4ff;
  cursor: pointer;
  user-select: none;
  border-radius: 4px;
  transition: background 0.15s;
}

.detail-copy:hover {
  color: #c7d8ff;
  background: rgb(255 255 255 / 8%);
}
</style>

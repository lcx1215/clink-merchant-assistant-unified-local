<script setup lang="ts">
import type {
  TrafficPercentageEntityList,
  VisualAllocation,
} from '../../api/strategy-type';

import type { MerchantChannelCoinfig } from '#/api/settings/chanel-config';

import { computed, ref, watch } from 'vue';

import { getPopupContainer } from '@vben/utils';

import {
  Alert,
  Button,
  InputNumber,
  message,
  Modal,
  Select,
} from 'ant-design-vue';

import { createVisualAllocation, normalizeFailureStrategy } from '../model';

const props = defineProps<{
  allocation: VisualAllocation[];
  channels: MerchantChannelCoinfig[];
  open: boolean;
}>();

const emit = defineEmits<{
  'update:allocation': [allocation: VisualAllocation[]];
  'update:open': [open: boolean];
}>();

const draft = ref<VisualAllocation[]>([]);
const [messageApi, messageContextHolder] = message.useMessage();

const channelOptions = computed(() =>
  props.channels.map((item) => ({
    label: item.channelAlias,
    value: item.channelAlias,
    channelCode: item.channelCode,
  })),
);

const totalPercentage = computed(() =>
  draft.value.reduce((sum, item) => sum + Number(item.percentage || 0), 0),
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    draft.value = props.allocation.map((item) => ({
      ...item,
      failureStrategy: normalizeFailureStrategy(item.failureStrategy),
    }));
  },
);

function handleAdd(value: unknown) {
  if (typeof value !== 'string') {
    return;
  }
  const channelAlias = value;
  const channel = props.channels.find(
    (item) => item.channelAlias === channelAlias,
  );
  if (
    !channel ||
    draft.value.some((item) => item.channelAlias === channelAlias)
  ) {
    return;
  }
  const allocation: TrafficPercentageEntityList = {
    channelAlias: channel.channelAlias,
    channelCode: channel.channelCode,
    percentage: 0,
  };
  draft.value.push(createVisualAllocation(allocation));
}

function handleRemove(channelAlias: string) {
  draft.value = draft.value.filter(
    (item) => item.channelAlias !== channelAlias,
  );
}

function handleOk() {
  if (draft.value.length === 0 || totalPercentage.value !== 100) {
    messageApi.error('Primary allocation must total 100%');
    return;
  }
  emit('update:allocation', draft.value);
  emit('update:open', false);
}
</script>

<template>
  <Modal
    :open="open"
    title="Channel allocation"
    width="720px"
    :ok-button-props="{
      disabled: draft.length === 0 || totalPercentage !== 100,
    }"
    :z-index="3600"
    @cancel="emit('update:open', false)"
    @ok="handleOk"
  >
    <component :is="messageContextHolder" />
    <div class="flex flex-col gap-3">
      <Select
        :get-popup-container="getPopupContainer"
        :options="channelOptions"
        placeholder="Add channel"
        show-search
        @change="handleAdd"
      />

      <div
        v-for="item in draft"
        :key="item.channelAlias"
        class="grid grid-cols-[1fr_140px_80px] items-center gap-3 rounded border p-2"
      >
        <div>
          <div class="font-medium">{{ item.channelAlias }}</div>
          <div class="text-xs text-slate-500">{{ item.channelCode }}</div>
        </div>
        <InputNumber
          v-model:value="item.percentage"
          :max="100"
          :min="1"
          addon-after="%"
          class="w-full"
        />
        <Button danger type="link" @click="handleRemove(item.channelAlias)">
          Remove
        </Button>
      </div>

      <Alert
        :message="`Total ${totalPercentage}%`"
        :type="totalPercentage === 100 ? 'success' : 'warning'"
        show-icon
      />
    </div>
  </Modal>
</template>

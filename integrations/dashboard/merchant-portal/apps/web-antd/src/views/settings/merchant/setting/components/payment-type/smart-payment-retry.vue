<script setup lang="ts">
import { ref } from 'vue';

import { cn } from '@vben/utils';

import { SyncOutlined } from '@ant-design/icons-vue';
import { Card, Spin, Tag, Tooltip } from 'ant-design-vue';

import { TableSwitch } from '#/components/table';

import { merchantRetryWithClink } from './api';
import { paymentMethodEmitter } from './emitter';
import { useRetryState } from './retry';

defineOptions({
  name: 'SmartPaymentRetry',
});

const props = defineProps<{
  merchantId?: string;
}>();

const { enableRetry, allowEditRetry } = useRetryState();

const loading = ref(false);
async function updateRetry(checked: any) {
  loading.value = true;
  await merchantRetryWithClink(checked, props.merchantId);
  paymentMethodEmitter.emit('reload');
  loading.value = false;
}
</script>

<template>
  <Card :bordered="true" :class="cn('w-full rounded-lg shadow-sm')">
    <Spin :spinning="loading">
      <div class="flex items-start gap-4">
        <div class="mt-1 flex-shrink-0">
          <div
            class="flex size-9 items-center justify-center rounded-full border border-gray-200 bg-white shadow-sm"
          >
            <SyncOutlined class="text-base text-gray-600" />
          </div>
        </div>
        <div class="flex flex-1 flex-col gap-2">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2">
              <span class="text-base font-bold text-gray-900">
                {{ $t('merchant.smartPaymentRetry.title') }}
              </span>
              <Tag
                :bordered="false"
                class="m-0 flex items-center rounded-md bg-green-50 px-2 py-0.5 text-xs font-bold text-green-600"
              >
                {{ $t('merchant.smartPaymentRetry.free') }}
              </Tag>
            </div>
            <Tooltip
              :title="$t('merchant.smartPaymentRetry.tooltip')"
              :overlay-class-name="allowEditRetry ? 'hidden' : ''"
            >
              <TableSwitch
                :checked="enableRetry"
                :api="updateRetry"
                checked-text=""
                un-checked-text=""
                :checked-value="true"
                :un-checked-value="false"
                :disabled="!allowEditRetry"
              />
            </Tooltip>
          </div>
          <div class="text-sm text-gray-500">
            {{ $t('merchant.smartPaymentRetry.description') }}
          </div>
          <div
            class="mt-1 rounded-md border border-gray-100 bg-gray-50 px-3 py-2 text-sm text-gray-600"
          >
            {{ $t('merchant.smartPaymentRetry.costDescription1') }}
            <span class="font-bold text-gray-900">{{
              $t('merchant.smartPaymentRetry.costDescription2')
            }}</span>
            .
          </div>
        </div>
      </div>
    </Spin>
  </Card>
</template>

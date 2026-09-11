<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import { onMounted, shallowRef } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { ClockCircleOutlined, CopyOutlined } from '@ant-design/icons-vue';
import {
  Card,
  Descriptions,
  DescriptionsItem,
  Skeleton,
  Tooltip,
} from 'ant-design-vue';

import { requestClient } from '#/api/request';
import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';

import { useCopy } from './hooks';

const props = defineProps<{ data: OrderInfo }>();

const { copyText } = useCopy();

export interface ChargeBackInfo {
  chargeBackId: string;
  channelDisputeId: string;
  channelCode: string;
  orderId: string;
  merchantId: string;
  customerId: string;
  disputeAmount: number;
  disputeCurrency: string;
  originalAmount: number;
  originalCurrency: string;
  reasonCode: string;
  reasonDescription?: any;
  networkReasonCode: string;
  status: number;
  statusDescription: string;
  // 截止时间
  evidenceDeadline: string;
  channelDisputeTime: string;
  closedTime?: any;
  createTime: string;
}

function getDisputedInfo(orderId: string) {
  return requestClient.get<ChargeBackInfo>(`/charge-back/order/${orderId}`);
}

const disputedInfo = shallowRef<ChargeBackInfo>();
onMounted(async () => {
  disputedInfo.value = await getDisputedInfo(props.data.orderId);
  console.log(disputedInfo.value);
});
</script>

<template>
  <div v-if="disputedInfo" class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.disputed.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div>
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem :label="$t('transaction.disputed.id')">
            <Tooltip placement="top" :title="$t('pages.common.copy')">
              <div
                :class="
                  cn(
                    'flex cursor-pointer items-center gap-1',
                    'rounded-[4px] border px-2 py-[4px]',
                    'font-semibold shadow-sm',
                    'text-[12px] hover:border-[#353A34]',
                  )
                "
                @click="copyText(disputedInfo.chargeBackId)"
              >
                <CopyOutlined /> {{ disputedInfo.chargeBackId }}
              </div>
            </Tooltip>
          </DescriptionsItem>

          <DescriptionsItem :label="$t('transaction.disputed.amount')">
            {{
              `${formatCurrencyAmount(
                disputedInfo.disputeAmount,
                disputedInfo.disputeCurrency,
              )} ${disputedInfo.disputeCurrency}`
            }}
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('transaction.disputed.evidenceDeadline')"
          >
            <div class="flex items-center gap-1">
              <ClockCircleOutlined />
              <LocalTimeTooltip :value="disputedInfo.evidenceDeadline ?? '-'" />
            </div>
          </DescriptionsItem>

          <DescriptionsItem :label="$t('transaction.disputed.reason')">
            {{ disputedInfo.reasonDescription ?? '-' }}
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('transaction.disputed.networkReasonCode')"
          >
            {{ disputedInfo.networkReasonCode ?? '-' }}
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
  <Skeleton active v-else />
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  @apply min-w-[100px] text-sm font-bold text-[#353A44];
}

:deep(.ant-descriptions-item-content) {
  @apply text-sm text-[#353A44];
}

:deep(.ant-descriptions-item) {
  padding-bottom: 12px !important;
}
</style>

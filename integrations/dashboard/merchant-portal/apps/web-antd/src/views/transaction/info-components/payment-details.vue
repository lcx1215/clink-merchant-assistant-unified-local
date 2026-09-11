<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import { computed } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined } from '@ant-design/icons-vue';
import { useClipboard } from '@vueuse/core';
import {
  Card,
  Descriptions,
  DescriptionsItem,
  message,
  Tooltip,
} from 'ant-design-vue';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { PaymentTypeDisplay } from '#/components/payment-type';

const props = defineProps<{ data: OrderInfo }>();

const { copy } = useClipboard({ legacy: true });
async function copyText(text: string) {
  await copy(text);
  message.success($t('transaction.details.copySuccess'));
}

const paymentInfo = computed(() => {
  return props.data.paymentMethodVoList[0]!.paymentInstrumentInfoWebVo;
});
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.details.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div>
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem :label="$t('transaction.details.id')">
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
                @click="copyText(data.orderId)"
              >
                <CopyOutlined /> {{ data.orderId }}
              </div>
            </Tooltip>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.details.merchantId')">
            <Tooltip
              placement="top"
              :title="$t('transaction.details.merchantId')"
            >
              <div
                :class="
                  cn(
                    'flex cursor-pointer items-center gap-1',
                    'rounded-[4px] border px-2 py-[4px]',
                    'font-semibold shadow-sm',
                    'text-[12px] hover:border-[#353A34]',
                  )
                "
                @click="copyText(data.merchantId)"
              >
                <CopyOutlined /> {{ data.merchantId }}
              </div>
            </Tooltip>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.paymentMethod.title')">
            <PaymentTypeDisplay
              :card-last-four="paymentInfo.cardLastFour"
              :card-scheme="paymentInfo.cardScheme"
              :payment-method-type="paymentInfo.paymentInstrumentType"
            />
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.details.description')">
            {{ data.remark || '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.details.lastUpdateTime')">
            <LocalTimeTooltip :value="data.updateTime || '-'" />
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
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

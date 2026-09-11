<script setup lang="ts">
import type { RemoteInvoiceVo } from '#/api/order/model';

import { computed, h } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined, RightOutlined } from '@ant-design/icons-vue';
import { Card, Descriptions, DescriptionsItem, Tooltip } from 'ant-design-vue';
import dayjs from 'dayjs';
import utcPlugin from 'dayjs/plugin/utc';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';

import { useCopy } from '../hooks';
import { useToSubscirption } from './helper';

const props = defineProps<{
  invoice: RemoteInvoiceVo;
}>();

dayjs.extend(utcPlugin);

const { copyText } = useCopy();

const invoiceStatusOptions = getDictOptions(DictEnum.clink_invoicing_status);
const amount = computed(() => {
  const { invoice } = props;
  return `${invoice.originalCurrency} ${formatCurrencyAmount(invoice.paymentAmount as any, invoice.originalCurrency)}`;
});

const { toSubscription } = useToSubscirption();

function formatTimestampToUtc(timestamp: number) {
  return dayjs.utc(timestamp).format('YYYY-MM-DD HH:mm:ss');
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between px-1">
      <SectionTitle class="-mx-1">
        {{ $t('transaction.subscription.invoice.title') }}
      </SectionTitle>
      <a-button
        size="middle"
        :icon="h(RightOutlined)"
        @click="() => toSubscription(invoice.subscriptionId)"
      />
    </div>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div>
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem
            :label="$t('transaction.subscription.invoice.invoiceId')"
          >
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
                @click="copyText(invoice.invoicingId)"
              >
                <CopyOutlined /> {{ invoice.invoicingId }}
              </div>
            </Tooltip>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('pages.common.status')">
            <DictTag :value="invoice.status" :dicts="invoiceStatusOptions" />
          </DescriptionsItem>

          <DescriptionsItem :label="$t('transaction.timeline.createTime')">
            <LocalTimeTooltip
              :value="formatTimestampToUtc(invoice.createTime)"
            />
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('transaction.subscription.invoice.amount')"
          >
            {{ amount }}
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

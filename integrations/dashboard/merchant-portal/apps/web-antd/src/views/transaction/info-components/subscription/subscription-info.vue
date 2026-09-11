<script setup lang="ts">
import type { RemoteSubscriptionVo } from '#/api/order/model';

import { h } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { CopyOutlined, RightOutlined } from '@ant-design/icons-vue';
import { Card, Descriptions, DescriptionsItem, Tooltip } from 'ant-design-vue';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

import { useCopy } from '../hooks';
import { useToSubscirption } from './helper';

defineProps<{
  subscription: RemoteSubscriptionVo;
}>();

const { copyText } = useCopy();

const statusOptions = getDictOptions(DictEnum.clink_subscription_status, true);

const { toSubscription } = useToSubscirption();
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex items-center justify-between px-1">
      <SectionTitle class="-mx-1">
        {{ $t('transaction.subscription.subscription.title') }}
      </SectionTitle>
      <a-button
        size="middle"
        :icon="h(RightOutlined)"
        @click="() => toSubscription(subscription.subscriptionId)"
      />
    </div>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div>
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem :label="$t('subscriptions.id')">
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
                @click="copyText(subscription.subscriptionId)"
              >
                <CopyOutlined /> {{ subscription.subscriptionId }}
              </div>
            </Tooltip>
          </DescriptionsItem>
          <DescriptionsItem :label="$t('pages.common.status')">
            <DictTag :value="subscription.status" :dicts="statusOptions" />
          </DescriptionsItem>

          <DescriptionsItem :label="$t('transaction.timeline.createTime')">
            <LocalTimeTooltip :value="subscription.createTime" />
          </DescriptionsItem>

          <DescriptionsItem :label="$t('developer.updateTime')">
            <LocalTimeTooltip :value="subscription.updateTime" />
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('subscriptions.details.subExpirationDate')"
          >
            <LocalTimeTooltip
              :value="subscription.currentPeriodEnd || subscription.trialEnd"
            />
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

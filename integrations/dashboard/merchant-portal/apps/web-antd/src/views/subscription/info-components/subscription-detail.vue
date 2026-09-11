<script setup lang="ts">
import type { SubscriptionInfo } from '#/api/subscription/model';

import { computed } from 'vue';

import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import { CopyOutlined } from '@ant-design/icons-vue';
import { Card, Descriptions, DescriptionsItem, Tooltip } from 'ant-design-vue';

import { LocalTimeTooltip, SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { PaymentTypeDisplay } from '#/components/payment-type';
import { getDictOptions } from '#/utils/dict';
import { useCopy } from '#/utils/hooks';

const props = defineProps<{ subscription: SubscriptionInfo }>();

const { copyText } = useCopy();

const billingOptions = getDictOptions(
  DictEnum.clink_subscription_billing_method,
);

const discount = computed(() => {
  return props.subscription.extraObject?.discount?.couponTerms ?? '-';
});
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('subscriptions.details.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small">
      <div class="py-2">
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem :label="$t('subscriptions.details.customerName')">
            {{ subscription.customerInfoVo.name }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('subscriptions.details.createTime')">
            <LocalTimeTooltip :value="subscription.createTime" />
          </DescriptionsItem>
          <DescriptionsItem :label="$t('subscriptions.details.subscriptionId')">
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
          <DescriptionsItem :label="$t('subscriptions.details.tax')">
            -
          </DescriptionsItem>
          <!-- 1为免费订阅激活 显示字段 -->
          <DescriptionsItem
            v-if="subscription.trialEnd && !subscription.currentPeriodEnd"
            :label="$t('subscriptions.details.trialExpirationDate')"
          >
            <LocalTimeTooltip :value="subscription.trialEnd ?? '-'" />
          </DescriptionsItem>

          <DescriptionsItem
            v-if="subscription.currentPeriodEnd"
            :label="$t('subscriptions.details.subExpirationDate')"
          >
            <LocalTimeTooltip :value="subscription.currentPeriodEnd ?? '-'" />
          </DescriptionsItem>

          <DescriptionsItem :label="$t('subscriptions.details.discount')">
            {{ discount }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('subscriptions.details.billingMethod')">
            <DictTag :value="subscription.billing" :dicts="billingOptions" />
          </DescriptionsItem>
          <DescriptionsItem :label="$t('subscriptions.details.paymentMethod')">
            <div
              v-if="subscription.cardLastFour"
              class="flex items-center gap-2"
            >
              <PaymentTypeDisplay
                :payment-method-type="subscription.paymentMethodType"
                :card-last-four="subscription.cardLastFour"
                :card-scheme="subscription.cardScheme"
              />
            </div>
            <span v-else>
              {{ $t('subscriptions.noCardLast4') }}
            </span>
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

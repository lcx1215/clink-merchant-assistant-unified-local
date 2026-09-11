<script setup lang="ts">
import type { SubscriptionInfo } from '#/api/subscription/model';

import { Card, Descriptions, DescriptionsItem, Tag } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';

defineProps<{ data: SubscriptionInfo }>();
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('subscriptions.cancel.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small">
      <div class="px-1 py-2">
        <Descriptions :column="1" size="small">
          <DescriptionsItem :label="$t('subscriptions.cancel.createTime')">
            {{ data.cancelAtPeriodEnd }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('subscriptions.cancel.reason')">
            <Tag class="mr-2" v-if="data.cancelReasonDesc">
              {{ data.cancelReasonDesc }}
            </Tag>
            <span v-if="data.remark">{{ data.remark ?? '-' }}</span>
            <!-- 没有匹配到原因 -->
            <template v-if="!data.cancelReasonDesc && !data.remark">
              -
            </template>
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  width: 300px;
  font-weight: bold;
}
</style>

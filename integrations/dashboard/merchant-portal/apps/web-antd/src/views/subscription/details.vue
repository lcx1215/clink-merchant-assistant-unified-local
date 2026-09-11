<script setup lang="ts">
import type { SubscriptionInfo } from '#/api/subscription/model';

import { onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';

import { DictEnum } from '@vben/constants';
import { useTabs } from '@vben/hooks';
import { $t } from '@vben/locales';

import { Card } from 'ant-design-vue';

import { subscriptionInfo } from '#/api/subscription';
import transactionSvg from '#/assets/transaction.svg';
import { MetadataDisplay } from '#/components/common';
import { StripeTag } from '#/components/migration';
import { renderDict } from '#/utils/render';

import {
  CancellationDetail,
  Events,
  Invoice,
  Pricing,
  SubscriptionDetail,
} from './info-components';
import SubscriptionInfoSkeleton from './info-components/subscription-info-skeleton.vue';
import SubscriptionActions from './subscription-actions.vue';

const route = useRoute();
const subscriptionId = route.params.id as string;
const { setTabTitle } = useTabs();
setTabTitle(`${$t('subscriptions.title')}: ${subscriptionId}`);

const info = ref<SubscriptionInfo>();
async function loadInfo() {
  const resp = await subscriptionInfo(subscriptionId);
  info.value = resp;
}
onMounted(loadInfo);

const eventRef = ref<InstanceType<typeof Events>>();
async function afterCancelSubscription() {
  // 刷新
  await loadInfo();
  // 刷新时间线
  eventRef.value?.rotation?.();
}
</script>

<template>
  <div>
    <div v-if="info" class="container relative my-8 flex flex-col">
      <Card size="small">
        <div class="flex items-center justify-between">
          <div class="flex items-center gap-3">
            <img
              :src="transactionSvg"
              alt=""
              class="pointer-events-none size-10"
            />

            <div class="flex flex-col gap-1">
              <component
                :is="
                  renderDict(info.status, DictEnum.clink_subscription_status)
                "
              />
              <span class="text-lg font-semibold">
                {{ info.remoteProductVo.name }}
              </span>
              <span class="text-[#596171]">
                {{
                  $t('subscriptions.customerPayment', [
                    info.customerInfoVo.name,
                    info.merchantName,
                  ])
                }}
                <StripeTag v-if="info.mirroring" />
              </span>
            </div>
          </div>
          <div v-if="!info.mirroring">
            <SubscriptionActions
              :subscription-id="subscriptionId"
              :subscription-info="info"
              @after-cancel="afterCancelSubscription"
            />
          </div>
        </div>
      </Card>
      <!-- 中间 -->
      <div class="mt-8 flex gap-10">
        <div class="flex flex-1 flex-col gap-6 overflow-auto">
          <!-- 有取消的情况再显示取消详情 -->
          <CancellationDetail v-if="info.cancelAtPeriodEnd" :data="info" />
          <Pricing :data="info" />
          <Invoice :data="info" />
          <Events
            v-access:code="['logFusion:log:list']"
            :subscription-id="info.subscriptionId"
          />
          <div class="h-10">
            <!-- 占位使用 -->
          </div>
        </div>
        <div class="flex w-[300px] shrink-0 flex-col gap-6">
          <SubscriptionDetail :subscription="info" />
          <MetadataDisplay :metadata="info.extraObject?.metadata" />
        </div>
      </div>
    </div>
    <SubscriptionInfoSkeleton class="container mt-8" v-else active />
  </div>
</template>

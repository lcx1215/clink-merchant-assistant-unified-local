<script setup lang="tsx">
import type { MerchantPayoutInfo } from '#/api/payout/model';

import { computed, onMounted, ref, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';

import { useVbenDrawer } from '@vben/common-ui';
import { DictEnum } from '@vben/constants';
import { cn } from '@vben/utils';

import {
  Breadcrumb,
  BreadcrumbItem,
  Descriptions,
  DescriptionsItem,
} from 'ant-design-vue';

import { payoutInfo, payoutTimeLine } from '#/api/payout';
import { DictTag } from '#/components/dict';
import { $t } from '#/locales';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';
import { BankView } from '#/views/balances/components';
import MerchantPayoutInfoComponent from '#/views/balances/components/merchant-payout-info.vue';

import payoutDrawer from '../payout-drawer.vue';
import infoDrawer from './info-drawer.vue';
import PayoutSkeleton from './payout-skeleton.vue';
import PayoutTimelineSection from './payout-timeline.vue';

const router = useRouter();
async function back() {
  router.push('/platform/payout');
}

const route = useRoute();
const payoutId = route.params.id as string;

const payout = shallowRef<MerchantPayoutInfo>();
const dataSource = shallowRef<any[]>([]);

const tableLoading = ref(false);
async function loadData() {
  // 主要信息
  const resp = await payoutInfo(payoutId);
  console.log(resp);
  payout.value = resp;
  // table
  tableLoading.value = true;
  const tableResp = await payoutTimeLine(payoutId);
  dataSource.value = tableResp ?? [];
  tableLoading.value = false;
}
onMounted(loadData);

const bankCard = computed(() => payout.value as any);

const options = getDictOptions(DictEnum.payout_order_status, true);

const [PayoutDrawer, payoutDrawerApi] = useVbenDrawer({
  connectedComponent: payoutDrawer,
});
function handleEdit() {
  const record = payout.value;
  payoutDrawerApi.setData({ record }).open();
}

const [InfoDrawer, drawerApi] = useVbenDrawer({
  connectedComponent: infoDrawer,
});
function handleInfo(record: any) {
  drawerApi.setData({ record }).open();
}
</script>

<template>
  <div class="container mb-10">
    <div v-if="payout" class="mt-5 flex flex-col">
      <div class="flex items-center justify-between">
        <Breadcrumb>
          <BreadcrumbItem>
            <a href="#" @click.prevent="back">
              {{ $t('menu.platform.payout') }}
            </a>
          </BreadcrumbItem>
          <BreadcrumbItem>
            {{ $t('pages.common.details') }}
          </BreadcrumbItem>
        </Breadcrumb>

        <a-button
          :disabled="[4, 2].includes(payout.payoutStatus)"
          type="primary"
          @click="handleEdit"
        >
          {{ $t('pages.common.edit') }}
        </a-button>
      </div>

      <div class="mt-10 flex gap-10">
        <div :class="cn('rounded-[6px] border p-4', 'flex-1')">
          <div class="text-[18px] font-semibold leading-[28px]">
            {{ $t('balance.info.section1') }}
          </div>

          <Descriptions class="mt-[16px]" :column="2" layout="vertical">
            <DescriptionsItem label="Payout ID">
              {{ payout.payoutId }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.amount')">
              <span class="font-bold">
                {{ formatCurrencyAmount(payout.payoutAmount, payout.currency) }}
                {{ payout.currency }}
              </span>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.transferCurrency')">
              {{ payout.transferCurrency }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.merchantName')">
              {{ payout.merchantName }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.createTime')">
              {{ payout.createTime }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.description')">
              {{ payout.desc }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.lastUpdate')">
              {{ payout.updateTime || '-' }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payoutAccount')">
              <!-- **** 1234 -->
              <div class="flex flex-col gap-[0.5]">
                <BankView :bank="bankCard" />
                <span class="text-[13px] text-black/60">
                  {{ payout.bankName }}
                </span>
              </div>
            </DescriptionsItem>
            <DescriptionsItem :label="$t('balance.payout.status')">
              <DictTag :value="payout.payoutStatus" :dicts="options" />
            </DescriptionsItem>

            <DescriptionsItem
              v-if="payout.channelBank"
              :label="$t('balance.payout.paymentBank')"
            >
              {{ payout.channelBank }}
            </DescriptionsItem>

            <DescriptionsItem
              v-if="payout.transferWalletAddress"
              :label="$t('balance.payout.paymentAddress')"
            >
              {{ payout.transferWalletAddress }}
            </DescriptionsItem>

            <DescriptionsItem
              v-if="payout.channelOrderId"
              :label="$t('balance.payout.paymentNo')"
            >
              {{ payout.channelOrderId }}
            </DescriptionsItem>

            <DescriptionsItem
              v-if="payout.failMessage"
              :span="2"
              :label="$t('balance.failureMessage')"
            >
              <span class="text-red-500">{{ payout.failMessage }}</span>
            </DescriptionsItem>
          </Descriptions>

          <MerchantPayoutInfoComponent
            v-if="payout.merchantDetails"
            :data="payout.merchantDetails"
          />
        </div>

        <!-- <div :class="cn('w-[500px] rounded-[6px] border p-4', 'flex flex-col')">
          <div class="text-[18px] font-semibold leading-[28px]">
            Current Status
          </div>
          <div class="flex flex-col">
            <Result
              status="success"
              title="Payment Complated"
              sub-title="successfully processed on 2025-08-11 20:15:38"
            />
          </div>
        </div> -->
      </div>

      <div :class="cn('mt-10 flex flex-col', 'rounded-[6px] border p-4')">
        <div class="text-[18px] font-semibold leading-[28px]">
          {{ $t('balance.info.section2') }}
        </div>
        <PayoutTimelineSection
          class="mt-10"
          :timeline="dataSource"
          @info="handleInfo"
        />
        <!-- <PayoutTimeline class="mt-6" /> -->
      </div>
    </div>
    <PayoutSkeleton v-if="false" />
    <PayoutDrawer @reload="loadData" />
    <InfoDrawer />
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions .ant-descriptions-row > th) {
  padding-bottom: 8px;
}

:deep(.ant-descriptions-item-content) {
  color: black;
}
</style>

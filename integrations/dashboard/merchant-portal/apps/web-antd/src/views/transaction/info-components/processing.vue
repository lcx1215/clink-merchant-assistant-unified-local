<script setup lang="ts">
import type { IProcessingDetails, OrderInfo } from '#/api/order/model';

import { computed, ref } from 'vue';

import { DictEnum } from '@vben/constants';

import { DownCircleOutlined, UpCircleOutlined } from '@ant-design/icons-vue';
import { Card, Descriptions, DescriptionsItem, Empty } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import { DictTag } from '#/components/dict';
import { getDictOptions } from '#/utils/dict';

const props = defineProps<{ data: OrderInfo }>();

const processingDetails = computed(() => props.data?.processingDetails ?? []);

// 任一失败字段有值即视为发生错误:错误码/错误信息全托和半托都显示;
// 原始错误码/原始错误信息仅半托(attributionType !== 0)显示
function hasFailureInfo(detail: IProcessingDetails) {
  return Boolean(
    detail.failureCode ||
    detail.failureReason ||
    detail.originalFailureCode ||
    detail.originalFailureReason,
  );
}

const collapse = ref(true);
const descriptionColumnCount = 1;

const channelOptions = getDictOptions(DictEnum.processing_detail_channel);

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;
</script>

<template>
  <div class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('transaction.processing.title') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col">
      <div v-if="processingDetails.length > 0" class="processing-description">
        <Descriptions
          :class="{ 'border-b': index < processingDetails.length - 1 }"
          v-for="(processingDetail, index) in processingDetails"
          :key="index"
          :column="descriptionColumnCount"
          size="small"
        >
          <!-- <DescriptionsItem :label="$t('pages.common.status')">
          <div class="text-primary">{{ channelInfoVo.status }}</div>
        </DescriptionsItem> -->

          <DescriptionsItem :label="$t('transaction.processing.processedBy')">
            <!-- {{ processingDetail.processedBy || '-' }} -->
            <DictTag
              v-if="processingDetail.processedBy"
              :dicts="channelOptions"
              :value="processingDetail.processedBy"
            />
          </DescriptionsItem>

          <!-- 当 processed by 是clink的时候，不展示 channel alias -->
          <DescriptionsItem
            v-if="processingDetail.processedBy !== 'clink'"
            :label="$t('transaction.processing.channelMerchantAccountAlias')"
          >
            {{ processingDetail.channelAlias || '-' }}
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('transaction.processing.statementDescriptor')"
          >
            {{ processingDetail.descriptor || '-' }}
          </DescriptionsItem>

          <!-- PED ID / 渠道交易 ID:详情页全部展示,为空兜底 '-' -->
          <DescriptionsItem :label="$t('transaction.pedId')">
            {{ processingDetail.paymentExecutionDetailId || '-' }}
          </DescriptionsItem>
          <DescriptionsItem :label="$t('transaction.channelTransactionId')">
            {{ processingDetail.channelTransactionId || '-' }}
          </DescriptionsItem>

          <DescriptionsItem
            :label="$t('transaction.processing.authorizationCode')"
          >
            {{ processingDetail.authorizationCode || '-' }}
          </DescriptionsItem>
          <DescriptionsItem label="CVC/CVV">
            {{ processingDetail.cvvCheckResult || '-' }}
          </DescriptionsItem>
          <DescriptionsItem label="AVS">
            {{ processingDetail.avsCheckResult || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="hasFailureInfo(processingDetail)"
            :label="$t('transaction.processing.failureCode')"
          >
            {{ processingDetail.failureCode || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="hasFailureInfo(processingDetail)"
            :label="$t('transaction.processing.failureReason')"
          >
            {{ processingDetail.failureReason || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="
              hasFailureInfo(processingDetail) &&
              processingDetail.attributionType !== 0
            "
            :label="$t('transaction.processing.originalFailureCode')"
          >
            {{ processingDetail.originalFailureCode || '-' }}
          </DescriptionsItem>
          <DescriptionsItem
            v-if="
              hasFailureInfo(processingDetail) &&
              processingDetail.attributionType !== 0
            "
            :label="$t('transaction.processing.originalFailureReason')"
          >
            {{ processingDetail.originalFailureReason || '-' }}
          </DescriptionsItem>

          <DescriptionsItem
            v-if="!processingDetail.threeDSCheckResult"
            label="3DS"
            :span="descriptionColumnCount"
          >
            Not Triggered
          </DescriptionsItem>

          <!-- 3ds详情 -->
          <template v-if="processingDetail.threeDSCheckResult">
            <DescriptionsItem label="3DS" :span="descriptionColumnCount">
              <template #default>
                <div class="cursor-pointer" @click="collapse = !collapse">
                  <UpCircleOutlined class="mr-1 opacity-45" v-if="!collapse" />
                  <DownCircleOutlined class="mr-1 opacity-45" v-else />
                  {{
                    processingDetail.threeDSCheckResult.threeDSCheckResult ||
                    'M'
                  }}
                </div>
              </template>
            </DescriptionsItem>
            <DescriptionsItem
              :span="descriptionColumnCount"
              v-if="!collapse"
              label=" - eci"
            >
              {{ processingDetail.threeDSCheckResult.eci ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :span="descriptionColumnCount"
              v-if="!collapse"
              label=" - isFrictionless"
            >
              {{ processingDetail.threeDSCheckResult.isFrictionless ?? '-' }}
            </DescriptionsItem>
            <DescriptionsItem
              :span="descriptionColumnCount"
              v-if="!collapse"
              label=" - threeDSVersion"
            >
              {{ processingDetail.threeDSCheckResult.threeDSVersion ?? '-' }}
            </DescriptionsItem>
          </template>
        </Descriptions>
      </div>
      <Empty v-else :image="simpleImage" />

      <!-- 命中的路由策略:与 processingDetails 解耦,只要订单分配过规则就显示 -->
      <Descriptions
        v-if="data.routingStrategyName"
        class="processing-description pt-4"
        :column="descriptionColumnCount"
        size="small"
      >
        <DescriptionsItem :label="$t('transaction.matchedRoutingStrategy')">
          {{ data.routingStrategyName }}
        </DescriptionsItem>
      </Descriptions>
    </Card>
  </div>
</template>

<style lang="scss">
.processing-description {
  display: flex;
  flex-direction: column;
  gap: 40px;

  .ant-descriptions-item-label {
    @apply text-sm font-bold text-[#353A44];

    flex: 1;
  }

  .ant-descriptions-item-content {
    @apply text-sm text-[#353A44];

    flex: 1;
    justify-content: end;
  }

  .ant-descriptions-item-container {
    justify-content: space-between;
  }

  .ant-descriptions-item {
    padding-bottom: 12px !important;
  }
}
</style>

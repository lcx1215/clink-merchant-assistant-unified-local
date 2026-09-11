<script setup lang="ts">
import type { ClawRefundVo } from './api/model';

import { ref } from 'vue';

import { useVbenModal } from '@vben/common-ui';
import { $t } from '@vben/locales';

import {
  Modal as AntModal,
  Descriptions,
  DescriptionsItem,
  Empty,
} from 'ant-design-vue';

import { LocalTimeTooltip } from '#/components/common';
import { DictTag } from '#/components/dict';
import { formatCurrencyAmount } from '#/utils/currency';
import { getDictOptions } from '#/utils/dict';

import { clawRefundList, clawRefundReview } from './api';

const emit = defineEmits<{ reload: [] }>();

const refundOptions = getDictOptions('clink_refund_order_status', true);
const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

const innerList = ref<ClawRefundVo[]>([]);
const actionLoadingId = ref('');

function isPendingReview(status: number | string) {
  return Number(status) === 13;
}

async function loadList() {
  modalApi.modalLoading(true);

  const { orderId } = modalApi.getData() as {
    list: ClawRefundVo[];
    orderId: string;
  };
  const resp = await clawRefundList({
    orderId,
    statusSet: [13],
  });

  innerList.value = resp.rows;

  modalApi.modalLoading(false);
}

async function submitReview(record: ClawRefundVo, approved: boolean) {
  try {
    actionLoadingId.value = record.refundOrderId;
    await clawRefundReview({
      refundOrderId: record.refundOrderId,
      approved,
    });
    // await loadList();
    modalApi.close();
    emit('reload');
  } finally {
    actionLoadingId.value = '';
  }
}

function handleReview(record: ClawRefundVo, approved: boolean) {
  const actionText = approved
    ? $t('transaction.clawRefund.confirmRefund')
    : $t('transaction.clawRefund.reject');
  const refundAmountText = `${formatCurrencyAmount(record.refundAmount, record.refundCurrency)} ${record.refundCurrency}`;

  AntModal.confirm({
    title: approved
      ? $t('transaction.clawRefund.confirmRefundTitle')
      : $t('transaction.clawRefund.rejectTitle'),
    centered: true,
    okText: actionText,
    cancelText: $t('common.cancel'),
    okButtonProps: approved ? undefined : { danger: true },
    content: `${$t('transaction.clawRefund.refundOrderId')}: ${record.refundOrderId}，${$t('transaction.clawRefund.refundAmount')}: ${refundAmountText}`,
    onOk: async () => {
      await submitReview(record, approved);
      await loadList();
    },
  });
}

const [BasicModal, modalApi] = useVbenModal({
  footer: false,
  fullscreenButton: false,
  async onOpenChange(isOpen) {
    if (!isOpen) {
      return null;
    }
    await loadList();
    return null;
  },
  onClosed() {
    innerList.value = [];
  },
});
</script>

<template>
  <BasicModal
    :title="$t('transaction.clawRefund.reviewTitle')"
    class="w-[800px]"
  >
    <div class="flex flex-col gap-4">
      <template v-if="innerList.length > 0">
        <div
          v-for="record in innerList"
          :key="record.refundOrderId"
          class="rounded-lg border p-4"
        >
          <div class="mb-4 flex items-center justify-between gap-4">
            <div>
              <div class="text-base font-medium">
                {{ $t('transaction.clawRefund.refundOrderId') }}:
                {{ record.refundOrderId }}
              </div>
              <div class="mt-1 text-sm text-[#596171]">
                {{ $t('transaction.createTime') }}:
                <LocalTimeTooltip :value="record.createTime || '-'" />
              </div>
            </div>
          </div>

          <Descriptions :column="2" bordered size="small" layout="vertical">
            <DescriptionsItem
              :label="$t('transaction.clawRefund.refundAmount')"
            >
              {{
                formatCurrencyAmount(record.refundAmount, record.refundCurrency)
              }}
              {{ record.refundCurrency }}
            </DescriptionsItem>
            <DescriptionsItem :label="$t('pages.common.status')">
              <DictTag :value="record.status" :dicts="refundOptions" />
            </DescriptionsItem>
          </Descriptions>

          <div
            v-if="isPendingReview(record.status)"
            class="mt-4 grid grid-cols-2 gap-3"
          >
            <a-button
              danger
              block
              :loading="actionLoadingId === record.refundOrderId"
              @click="handleReview(record, false)"
            >
              {{ $t('transaction.clawRefund.reject') }}
            </a-button>
            <a-button
              type="primary"
              block
              :loading="actionLoadingId === record.refundOrderId"
              @click="handleReview(record, true)"
            >
              {{ $t('transaction.clawRefund.confirmRefund') }}
            </a-button>
          </div>
        </div>
      </template>

      <Empty v-else :image="simpleImage" />
    </div>
  </BasicModal>
</template>

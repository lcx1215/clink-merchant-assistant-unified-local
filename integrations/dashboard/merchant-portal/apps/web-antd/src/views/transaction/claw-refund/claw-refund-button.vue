<script setup lang="ts">
import type { ClawRefundVo } from './api/model';

import { computed, onMounted, shallowRef } from 'vue';

import { useVbenModal } from '@vben/common-ui';

import { clawRefundList } from './api';
import clawRefundModal from './claw-refund-modal.vue';

interface Props {
  orderId: string;
}

const props = defineProps<Props>();

const emit = defineEmits<{ reload: [] }>();

const refundList = shallowRef<ClawRefundVo[]>([]);
async function loadData() {
  const resp = await clawRefundList({
    orderId: props.orderId,
    statusSet: [13],
  });
  refundList.value = resp.rows;
}
onMounted(loadData);

const showClawRefund = computed(() => {
  return refundList.value.length > 0;
});

const [RefundListModal, modalApi] = useVbenModal({
  connectedComponent: clawRefundModal,
});
function handleClick() {
  modalApi.setData({ orderId: props.orderId, list: refundList.value }).open();
}

async function handleReload() {
  await loadData();
  emit('reload');
}
</script>

<template>
  <div>
    <a-button v-if="showClawRefund" type="link" @click="handleClick">
      {{ $t('transaction.clawRefund.reviewTitle') }} ({{ refundList.length }})
    </a-button>
    <RefundListModal @reload="handleReload" />
  </div>
</template>

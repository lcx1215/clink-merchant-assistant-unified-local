<script setup lang="ts">
import type { OrderInfo } from '#/api/order/model';

import InvoiceInfo from './invoice-info.vue';
import SubscriptionInfo from './subscription-info.vue';

interface Props {
  orderInfo: OrderInfo;
}

defineProps<Props>();
</script>

<template>
  <div class="flex flex-col gap-10">
    <InvoiceInfo
      v-if="orderInfo.remoteInvoiceVo"
      :invoice="orderInfo.remoteInvoiceVo"
    />

    <SubscriptionInfo
      v-if="orderInfo.remoteSubscriptionVo"
      :subscription="orderInfo.remoteSubscriptionVo"
    />
  </div>
</template>

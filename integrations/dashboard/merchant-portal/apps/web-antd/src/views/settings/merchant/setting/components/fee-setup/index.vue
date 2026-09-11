<script setup lang="ts">
import MerchantExchangeRate from './merchant-exchange-rate.vue';
import MerchantRatio from './merchant-ratio.vue';
import SettlementFeesRefactor from './settlement-fees-refactor.vue';
</script>

<template>
  <div class="flex flex-col gap-6">
    <SettlementFeesRefactor v-access:code="['settlement:feeContract:list']" />
    <MerchantRatio v-access:code="['settlement:depositContract:get']" />
    <MerchantExchangeRate />
  </div>
</template>

<script setup lang="ts">
import type { BankListData } from '#/api/payout/model';

import { computed } from 'vue';

const props = defineProps<{
  bank: BankListData;
}>();

const isCrypto = computed(() => {
  return (
    props.bank.accountType === 'CRYPTO' ||
    props.bank.accountType === '2' ||
    !props.bank.countryCode
  );
});
</script>

<template>
  <div class="flex flex-col">
    <!-- <span>{{ bank.accountName }}</span> -->
    <div class="flex items-center gap-2">
      <span
        v-if="isCrypto"
        class="rounded bg-gray-100 px-1 font-mono text-xs font-bold"
      >
        {{ bank.networkType || 'CRYPTO' }}
      </span>
      <img
        v-else
        class="size-6"
        :src="`https://cdn.clinkbill.com/public/assets/country-flags/${bank.countryCode.toLowerCase()}.svg`"
      />
      {{ bank.accountNo }}
    </div>
  </div>
</template>

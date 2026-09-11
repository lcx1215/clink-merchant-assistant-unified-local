<script setup lang="ts">
import { onMounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';

import { SkeletonButton } from 'ant-design-vue';

import { dictDataInfo } from '#/api/system/dict/dict-data';
import { formatCurrencyAmount } from '#/utils/currency';

import { getMerchantBalance } from '../api';

const balanceList = ref<{ label: string; value: string }[]>([]);
const loading = ref(false);

onMounted(async () => {
  loading.value = true;
  try {
    const [resp, dictOptions] = await Promise.all([
      getMerchantBalance(),
      dictDataInfo(DictEnum.balance_type),
    ]);
    balanceList.value = resp.map((item) => {
      const formatCurrency = formatCurrencyAmount(
        item.currentUsedBalance,
        item.currency,
      );
      return {
        label:
          dictOptions.find((d) => d.dictValue === item.balanceType)
            ?.dictLabel || item.balanceType,
        value: `${item.currency} ${formatCurrency}`,
      };
    });
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div>
    <template v-if="loading">
      <div
        v-for="i in 3"
        :key="i"
        class="flex h-12 items-center justify-between px-6"
        :class="{ 'border-b border-slate-100': i < 3 }"
      >
        <SkeletonButton
          :active="true"
          size="small"
          :style="{ width: '100px', height: '16px' }"
        />
        <SkeletonButton
          :active="true"
          size="small"
          :style="{ width: '72px', height: '16px' }"
        />
      </div>
    </template>
    <template v-else>
      <div
        v-for="(item, index) in balanceList"
        :key="item.label"
        class="flex h-12 items-center justify-between px-6 text-sm text-[#353A44] transition-colors duration-200 hover:bg-slate-50/70"
        :class="{
          'border-b border-slate-100': index < balanceList.length - 1,
        }"
      >
        <span class="font-medium">{{ item.label }}</span>
        <span class="tabular-nums">{{ item.value }}</span>
      </div>
    </template>
  </div>
</template>

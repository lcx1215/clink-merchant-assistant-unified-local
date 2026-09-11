<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

import { DictEnum } from '@vben/constants';
import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { Card, Empty, Spin } from 'ant-design-vue';

import { getBalance } from '#/api/system/balance';
import { dictDataInfo } from '#/api/system/dict/dict-data';
import { SectionTitle } from '#/components/common';
import { formatCurrencyAmount } from '#/utils/currency';

import { emitter } from '../common';

const list = ref<{ label: string; value: string }[]>([]);
const loading = ref(false);
async function loadData() {
  loading.value = true;

  const [resp, dictOptions] = await Promise.all([
    getBalance(),
    dictDataInfo(DictEnum.balance_type),
  ]);
  // console.log(resp);
  list.value = resp.map((item) => ({
    label:
      // 国际化处理
      dictOptions.find((d) => d.dictValue === item.balanceType)?.dictLabel ||
      item.balanceType,
    value: `${item.currency} ${formatCurrencyAmount(Number(item.currentUsedBalance), item.currency)}`,
  }));

  loading.value = false;
}
onMounted(loadData);

const twoItem = computed(() => {
  return list.value.slice(0, 3);
});

const simpleImage = Empty.PRESENTED_IMAGE_SIMPLE;

onMounted(() => {
  emitter.on('payout', loadData);
  emitter.on('cancelPayout', loadData);
});

onUnmounted(() => {
  emitter.off('payout');
  emitter.off('cancelPayout');
});

const commonClass = cn(
  'flex h-12 items-center justify-between px-2 text-sm font-medium',
);

const cardBodyClass = cn('overflow-y-auto');
</script>

<template>
  <div class="flex flex-col gap-3 text-[#30343D]">
    <SectionTitle>
      {{ $t('balance.balanceSummary') }}
    </SectionTitle>

    <Spin :spinning="loading">
      <Card size="small" :bordered="false">
        <div :class="cardBodyClass">
          <template v-if="list.length > 0">
            <div
              v-for="(item, index) in twoItem"
              :key="item.label"
              :class="
                cn(commonClass, {
                  'border-b border-slate-100': index < twoItem.length - 1,
                })
              "
            >
              <span>{{ item.label }}</span>
              <span>{{ item.value }}</span>
            </div>
          </template>
          <Empty v-else class="py-[24px]" :image="simpleImage" />
        </div>
      </Card>
    </Spin>
  </div>
</template>

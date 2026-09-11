<script setup lang="ts">
import { onUnmounted } from 'vue';

import { cn } from '@vben/utils';

import { Card } from 'ant-design-vue';

import { SectionTitle } from '#/components/common';
import PayoutSection from '#/views/home/today/payout.vue';

import { emitter } from '../emitter';

onUnmounted(() => {
  emitter.off('toPayout');
});

const cardBodyClass = cn('overflow-y-auto');
</script>

<template>
  <div class="flex flex-col gap-3 text-[#30343D]">
    <div class="flex items-center justify-between">
      <SectionTitle>
        {{ $t('balance.payouts') }}
      </SectionTitle>

      <a-button size="small" @click="emitter.emit('toPayout')">
        {{ $t('home.view') }}
      </a-button>
    </div>
    <Card size="small" :bordered="false">
      <div :class="cardBodyClass">
        <PayoutSection />
      </div>
    </Card>
  </div>
</template>

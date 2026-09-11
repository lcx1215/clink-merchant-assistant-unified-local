<script setup lang="ts">
import { useRouter } from 'vue-router';

import { $t } from '@vben/locales';

import { message } from 'ant-design-vue';
import { storeToRefs } from 'pinia';

import { useBalanceAccessGateStore } from '#/store/balance-access-gate';

const router = useRouter();
const gate = useBalanceAccessGateStore();
const { cardVisible, copy } = storeToRefs(gate);

async function handleAction() {
  try {
    // 简易 && showGuide=false 时翻 showGuide（让 home 指引显现）；普通商户 / 已翻则空转
    await gate.enterAuth();
  } catch {
    message.error($t('balance.accessGate.retryLater'));
    return; // 翻转失败不跳转，用户可重试
  }
  // 导航被守卫重定向 / 取消会 reject，未捕获会冒成 unhandledrejection；这里吞掉即可（无需提示）
  router.push('/kyb').catch(() => {});
}
</script>

<template>
  <section
    v-if="cardVisible"
    class="mb-4 flex items-center justify-between gap-4 rounded-lg border-l-4 bg-white px-5 py-4"
    :class="{
      'border-l-[#ff8f1f]': copy.cls === 'review',
      'border-l-[#f5222d]': copy.cls === 'rejected',
      'border-l-[#ff6d43]': copy.cls === 'required',
    }"
    aria-live="polite"
  >
    <div class="min-w-0 flex-1">
      <h2 class="m-0 text-base font-bold text-[#202b3a]">
        {{ $t(copy.titleKey) }}
      </h2>
      <p class="mt-1.5 text-sm leading-normal text-[#667085]">
        {{ $t(copy.descKey) }}
      </p>
    </div>
    <a-button type="primary" @click="handleAction">
      {{ $t(copy.actionKey) }}
    </a-button>
  </section>
</template>

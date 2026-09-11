<script setup lang="ts">
import { computed } from 'vue';

import { Button } from 'ant-design-vue';

import { $t } from '#/locales';
import { useOnboardingStore } from '#/store/onboarding';

const emit = defineEmits<{ expand: [] }>();

const onboarding = useOnboardingStore();

const done = computed(() => onboarding.completedCount);
const total = computed(() => onboarding.totalCount);
const pct = computed(() =>
  total.value > 0 ? Math.round((done.value / total.value) * 100) : 0,
);
// 取当前开户分支（KYB/KYC）的合并认证状态，只区分两种：审核中 / 审核未通过
const reviewing = computed(() => onboarding.authStatus === 'REVIEW');
// 审核未通过：REJECTED 与 sumsub 的 RETRY / ERROR 一并归入（不再单列「需重试 / 异常」）
const kybRejected = computed(() =>
  ['ERROR', 'REJECTED', 'RETRY'].includes(onboarding.authStatus),
);

const subtitle = computed(() => {
  if (onboarding.allCompleted) {
    return $t('getting-started.collapsedAllDone');
  }
  if (reviewing.value) {
    return $t('getting-started.collapsedReviewing', {
      done: done.value,
      total: total.value,
      count: 1,
    });
  }
  if (kybRejected.value) {
    return $t('getting-started.collapsedRejected', {
      done: done.value,
      total: total.value,
    });
  }
  return $t('getting-started.collapsedSubtitle', {
    done: done.value,
    total: total.value,
  });
});
</script>

<template>
  <div
    class="bg-card border-border mb-6 flex items-center gap-4 rounded-xl border px-4 py-3 shadow-sm"
  >
    <div
      class="bg-primary/10 flex size-9 shrink-0 items-center justify-center rounded-lg text-lg"
    >
      🚀
    </div>
    <div class="min-w-0 flex-1">
      <div class="text-foreground text-sm font-semibold">
        {{ $t('getting-started.collapsedTitle') }}
      </div>
      <div class="text-muted-foreground truncate text-xs">{{ subtitle }}</div>
    </div>
    <div class="bg-muted h-1.5 w-28 overflow-hidden rounded-full">
      <div
        class="from-primary h-full rounded-full bg-gradient-to-r to-rose-500 transition-all"
        :style="{ width: `${pct}%` }"
      ></div>
    </div>
    <span class="text-muted-foreground w-9 text-right text-xs tabular-nums">
      {{ pct }}%
    </span>
    <Button type="primary" size="small" @click="emit('expand')">
      {{ $t('getting-started.expand') }}
    </Button>
  </div>
</template>

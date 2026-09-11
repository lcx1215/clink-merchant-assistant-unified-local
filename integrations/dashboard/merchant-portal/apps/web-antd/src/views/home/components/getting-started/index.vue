<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';

import { Button } from 'ant-design-vue';

import { $t } from '#/locales';
import { useOnboardingStore } from '#/store/onboarding';

import CelebrationModal from './celebration-modal.vue';
import CollapsedBar from './collapsed-bar.vue';
import TaskList from './task-list.vue';

const onboarding = useOnboardingStore();

const celebrationOpen = ref(false);

const collapsed = computed(() => onboarding.current.panelCollapsed);
// 仅邀请码注册用户（panelVisible）才展示上线指引面板
const visible = computed(() => onboarding.panelVisible);
const done = computed(() => onboarding.completedCount);
const total = computed(() => onboarding.totalCount);
const pct = computed(() =>
  total.value > 0 ? Math.round((done.value / total.value) * 100) : 0,
);
// 取当前开户分支（KYB/KYC）的合并认证状态，只区分两种标签：审核中 / 审核未通过
const reviewing = computed(() => onboarding.authStatus === 'REVIEW');
// 审核未通过：REJECTED 与 sumsub 的 RETRY / ERROR 一并归入（不再单列「需重试 / 异常」）
const kybRejected = computed(() =>
  ['ERROR', 'REJECTED', 'RETRY'].includes(onboarding.authStatus),
);

onMounted(() => {
  // 引导任务状态以服务端 /guide 为准，进入 Home 时拉取一次
  onboarding.refreshGuide();
});

// 3/3 完成且本次会话未弹过 → 弹一次庆祝弹窗（面板不再自动隐藏，弹窗提示用户点击「完成」退出）
// 闸门：
// - showGuide：后端统一判断「邀请码用户 + 环境开放」才弹，避免非邀请码用户在 scope 退化或本地
//   计数恰好 3/3 时误弹，与面板展示口径一致
// - !guideCompleted：后端权威——一旦 /guide 返回已完成（用户点过「完成」），跨会话 / 换浏览器都不再弹
// - !celebrationShown：本地兜底——未点完成前，已弹过的本次不再重复弹
watch(
  () => onboarding.allCompleted,
  (all) => {
    if (
      all &&
      onboarding.guide.showGuide &&
      !onboarding.guide.guideCompleted &&
      !onboarding.celebrationShown
    ) {
      celebrationOpen.value = true;
      onboarding.setCelebrationShown(true);
    }
  },
  { immediate: true },
);

function onCelebrationClose() {
  celebrationOpen.value = false;
}
</script>

<template>
  <div v-if="visible" class="mb-9" data-tour-anchor="onboarding-panel">
    <!-- 窄条 -->
    <CollapsedBar
      v-if="collapsed"
      @expand="onboarding.setPanelCollapsed(false)"
    />

    <!-- 完整面板 -->
    <section v-else>
      <!-- 头部卡片：圆角描边 + 白底，与下方任务列表样式统一 -->
      <div class="border-border bg-card mb-4 rounded-xl border p-5 shadow-sm">
        <div class="mb-1.5 flex items-center gap-3.5">
          <h2 class="text-foreground text-2xl font-bold">
            {{ $t('getting-started.panelTitle') }}
          </h2>
          <!-- 进度徽标（含审核中 / 被拒子态）；「完成」按钮已移至任务列表底部 -->
          <span
            class="bg-primary/10 text-primary rounded-full px-2.5 py-0.5 text-xs font-semibold"
          >
            {{ done }} / {{ total }}
            <span v-if="reviewing" class="opacity-70">
              · {{ $t('getting-started.reviewingTip', { count: 1 }) }}
            </span>
            <span v-else-if="kybRejected" class="text-destructive">
              · {{ $t('getting-started.tasks.kyb.rejected') }}
            </span>
          </span>
          <Button
            type="default"
            size="small"
            class="text-muted-foreground ml-auto self-center"
            @click="onboarding.setPanelCollapsed(true)"
          >
            — {{ $t('getting-started.collapse') }}
          </Button>
        </div>
        <!-- 进度条 -->
        <div class="bg-muted h-1.5 overflow-hidden rounded-full">
          <div
            class="from-primary h-full rounded-full bg-gradient-to-r to-rose-500 transition-all"
            :style="{ width: `${pct}%` }"
          ></div>
        </div>
      </div>

      <!-- data-tour-anchor：第 6 步 panel 分支气泡垂直对齐到步骤区顶部（与步骤齐平） -->
      <div data-tour-anchor="onboarding-tasks">
        <TaskList />
      </div>
    </section>
  </div>

  <!-- 庆祝弹窗独立于面板渲染：全部完成后面板已隐藏，弹窗仍需展示 -->
  <CelebrationModal :open="celebrationOpen" @close="onCelebrationClose" />
</template>

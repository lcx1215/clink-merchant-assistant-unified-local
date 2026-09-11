<script setup lang="ts">
import type { SnsWebSdk } from '@sumsub/websdk';

import type { KycStatus, SumsubStatus } from '#/api/portal/kyb/model';

import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue';

import { preferences } from '@vben/preferences';

import snsWebSdk from '@sumsub/websdk';
import { Button, message, Modal } from 'ant-design-vue';

import { getKycSdkToken, kycStatusToSumsub } from '#/api/portal/kyb';
import { $t } from '#/locales';
import { useKybStore } from '#/store/kyb';
import { useOnboardingStore } from '#/store/onboarding';

import { sumsubIdDocTypeLabel } from '../../options';

const onboarding = useOnboardingStore();
const kyb = useKybStore();

/** 徽标态（本地展示用；权威态在 /guide 的 sumsubStatus） */
const status = ref<SumsubStatus>('not_started');

/** Sumsub 回传的身份信息（来自 /guide kycApplication，不另发请求）；三项皆空则不展示。 */
const identity = computed<null | {
  docNumber: string;
  docType: string;
  name: string;
}>(() => {
  const app = onboarding.guide.kycApplication;
  const name = app?.sumsubApplicantName ?? '';
  const docType = app?.sumsubIdDocType ?? '';
  const docNumber = app?.sumsubIdDocNumber ?? '';
  if (!name && !docType && !docNumber) {
    return null;
  }
  return { name, docType, docNumber };
});

const dash = '—';

/** 身份信息区域行（标签 + 值），证件号明文不脱敏 */
const identityRows = computed<[string, string][]>(() => {
  const info = identity.value;
  if (!info) {
    return [];
  }
  return [
    [$t('kyb.verify.identity.name'), info.name || dash],
    [
      $t('kyb.verify.identity.idType'),
      sumsubIdDocTypeLabel(info.docType) || dash,
    ],
    [$t('kyb.verify.identity.idNumber'), info.docNumber || dash],
  ];
});

/** 是否已有 applicant（在途 / 历史申请人） */
const hasApplicant = computed(() =>
  Boolean(onboarding.guide.kycApplication?.applicantId),
);

/** 已提交、等 webhook 落库（有 applicant 但仍 not_started）：不放开重发，避免生成重复 applicant */
const awaitingWebhook = computed(
  () => hasApplicant.value && status.value === 'not_started',
);

/** 是否展示「开始 / 重新验证」按钮：已提交（awaitingWebhook / 持久化标记）后不再给入口。 */
const canStart = computed(
  () =>
    !awaitingWebhook.value &&
    !kyb.sumsubSubmitted &&
    ['error', 'not_started', 'rejected', 'retry'].includes(status.value),
);

/** SDK 挂载容器与实例 */
const containerRef = ref<HTMLElement>();
let sdkInstance: null | SnsWebSdk = null;
/** 已卸载标记：异步回调据此跳过对已销毁组件的写入 */
let unmounted = false;
/** 验证弹窗是否打开（SDK 在弹窗内拉起；手动关闭） */
const modalOpen = ref(false);
/** 拉取 token / 初始化中（按钮 loading） */
const launching = ref(false);

/**
 * 是否展示「审核中」徽标：弹窗关闭、且已提交进审核（status=review / awaitingWebhook /
 * 已提交标记）。弹窗打开期间不展示，避免与 SDK 页内状态歧义。
 */
const showReviewingBadge = computed(
  () =>
    !modalOpen.value &&
    status.value !== 'approved' &&
    (status.value === 'review' || awaitingWebhook.value || kyb.sumsubSubmitted),
);

/** 状态徽标（文案 + 配色）：approved 优先且不受弹窗限制；弹窗打开期间其余态不展示。 */
const statusBadge = computed<null | { class: string; text: string }>(() => {
  const base = 'rounded-full border px-3 py-1 text-xs font-semibold';
  if (status.value === 'approved') {
    return {
      class: `${base} border-green-200 bg-green-50 text-green-600`,
      text: $t('kyb.verify.status.approved'),
    };
  }
  if (modalOpen.value) {
    return null;
  }
  if (showReviewingBadge.value) {
    return {
      class: `${base} border-amber-200 bg-amber-50 text-amber-600`,
      text: $t('kyb.verify.status.review'),
    };
  }
  if (status.value === 'retry') {
    return {
      class: `${base} border-orange-200 bg-orange-50 text-orange-600`,
      text: $t('kyb.verify.status.retry'),
    };
  }
  if (status.value === 'rejected') {
    return {
      class: `${base} border-red-200 bg-red-50 text-red-600`,
      text: $t('kyb.verify.status.rejected'),
    };
  }
  if (status.value === 'error') {
    return {
      class: `${base} border-red-200 bg-red-50 text-red-600`,
      text: $t('kyb.verify.status.error'),
    };
  }
  return null;
});

/** Sumsub 界面语言跟随站点 i18n（zh / en） */
function sumsubLang() {
  return preferences.app.locale.startsWith('zh') ? 'zh' : 'en';
}

function destroySdk() {
  try {
    sdkInstance?.destroy();
  } catch (error) {
    console.error('KYB: 销毁 Sumsub SDK 失败', error);
  }
  sdkInstance = null;
}

/** 轮询终止态：只要不是 REQUIRED（未开始）即停。 */
function isPollResolved(status?: KycStatus) {
  return !!status && status !== 'REQUIRED';
}

/** 状态唯一来源：刷新 /guide 回写徽标并返回；SDK 事件不直接写状态 */
async function refreshStatus(): Promise<KycStatus | undefined> {
  let sumsubStatus: KycStatus | undefined;
  try {
    const guide = await onboarding.refreshGuide({ force: true });
    sumsubStatus = guide.sumsubStatus;
  } catch (error) {
    console.error('KYB: 刷新 Sumsub 状态失败', error);
    return undefined;
  }
  // 已卸载 / 出错挂起时不回写：避免写已销毁组件或覆盖刚置的 'error'
  if (unmounted || pollSuspended) {
    return sumsubStatus;
  }
  const nextStatus = kycStatusToSumsub(sumsubStatus);
  status.value = nextStatus;
  // /guide 权威态一旦推进出 not_started（REQUIRED），即清持久化的「已提交」标记，交权威态接管显示
  if (nextStatus !== 'not_started') {
    kyb.setSumsubSubmitted(false);
  }
  return sumsubStatus;
}

/** 轮询定时器句柄 */
let pollTimer: null | ReturnType<typeof setTimeout> = null;
/** 本轮轮询起始时刻（退避基准；0 表示未在轮询）。里程碑事件用 startPoll(true) 重置基准 */
let pollStartedAt = 0;
/** 连续 /guide 刷新失败次数：达上限即熔断停轮 */
let pollErrorCount = 0;
/** SDK 出错后挂起轮询 / 回写：避免在途事件或 refreshStatus 覆盖刚置的 'error'，start 时解除 */
let pollSuspended = false;
/** 退避间隔封顶 15s；无总时长上限，轮到状态解析或熔断才停 */
const POLL_MAX_INTERVAL = 15_000;
/** 连续刷新失败上限：超过即熔断停轮 */
const POLL_MAX_ERRORS = 3;

function stopPoll() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  pollStartedAt = 0;
  pollErrorCount = 0;
}

/** 退避间隔：0-9s→3s；9-30s→6s；30-60s→12s；>60s→15s */
function nextPollDelay(elapsed: number) {
  if (elapsed < 9000) {
    return 3000;
  }
  if (elapsed < 30_000) {
    return 6000;
  }
  if (elapsed < 60_000) {
    return 12_000;
  }
  return POLL_MAX_INTERVAL;
}

/** 启动 / 续接轮询，直到状态解析或熔断。resetBackoff=true 把退避拉回密集态，供里程碑事件加速抓 REVIEW */
function startPoll(resetBackoff = false) {
  if (unmounted || pollSuspended) {
    return;
  }
  if (resetBackoff || !pollStartedAt) {
    pollStartedAt = Date.now();
    pollErrorCount = 0;
  }
  scheduleNextPoll();
}

/** 按退避间隔排下一次轮询；已卸载 / 未在轮询则收尾 */
function scheduleNextPoll() {
  if (pollTimer) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  // 已卸载 / 已 stopPoll 则不再武装：异步回调恢复后可能重入此处
  if (unmounted || !pollStartedAt) {
    return;
  }
  const elapsed = Date.now() - pollStartedAt;
  pollTimer = setTimeout(async () => {
    pollTimer = null;
    const sumsubStatus = await refreshStatus();
    if (unmounted) {
      return;
    }
    // undefined = /guide 失败；连续失败达上限熔断，偶发则继续重试
    if (sumsubStatus === undefined) {
      pollErrorCount += 1;
      if (pollErrorCount >= POLL_MAX_ERRORS) {
        console.error('KYB: 连续刷新 Sumsub 状态失败，停止轮询');
        stopPoll();
        return;
      }
      scheduleNextPoll();
      return;
    }
    pollErrorCount = 0;
    if (isPollResolved(sumsubStatus)) {
      stopPoll();
      return;
    }
    scheduleNextPoll();
  }, nextPollDelay(elapsed));
}

/** 用 token 初始化并挂载 WebSDK 到容器 */
function mountSdk(token: string) {
  if (!containerRef.value) {
    return;
  }
  destroySdk();
  sdkInstance = snsWebSdk
    // token 过期换发；失败上抛交 onError，避免空 token 冻结 iframe
    .init(token, async () => {
      const res = await getKycSdkToken();
      if (!res.token) {
        throw new Error('Sumsub token refresh returned empty token');
      }
      return res.token;
    })
    .withConf({ lang: sumsubLang() })
    .withOptions({ addViewportTag: false, adaptIframeHeight: true })
    // 不直接写状态，统一轮询 /guide；里程碑事件（提交 / 审核完成）用 startPoll(true) 加速抓 REVIEW
    .on('idCheck.onApplicantSubmitted', () => {
      // 用户在弹窗内完成资料提交：置位持久化标记，关闭弹窗 / 跨步骤刷新后仍乐观展示「审核中」
      kyb.setSumsubSubmitted(true);
      startPoll(true);
    })
    .on('idCheck.applicantStatus', () => startPoll())
    .on('idCheck.onApplicantStatusChanged', () => startPoll())
    .on('idCheck.applicantReviewComplete', () => startPoll(true))
    .on('idCheck.onError', (payload) => {
      console.error('KYB: Sumsub SDK 错误', payload);
      // 停轮并挂起，避免在途事件 / refreshStatus 覆盖刚置的 'error'
      stopPoll();
      pollSuspended = true;
      status.value = 'error';
      message.error($t('kyb.verify.sdkError'));
      // 验证出错：关闭弹窗回到主界面；清提交标记，让用户重见 error 态与「重新验证」按钮
      modalOpen.value = false;
      kyb.setSumsubSubmitted(false);
      destroySdk();
    })
    .build();
  sdkInstance.launch(containerRef.value);
}

/** 点击「开始 / 重新验证」：拉取 token 后在弹窗内拉起 SDK */
async function start() {
  if (launching.value) {
    return;
  }
  launching.value = true;
  try {
    const { token } = await getKycSdkToken();
    if (!token) {
      message.error($t('kyb.verify.loadFailed'));
      return;
    }
    // 打开验证弹窗，解除上次 onError 的挂起，让新 SDK 事件可 arm 轮询
    modalOpen.value = true;
    pollSuspended = false;
    // 等弹窗内容器渲染后再挂载 SDK（状态以 /guide 为准）
    await nextTick();
    mountSdk(token);
  } catch (error) {
    console.error('KYB: 获取 Sumsub token 失败', error);
    message.error($t('kyb.verify.loadFailed'));
    modalOpen.value = false;
  } finally {
    launching.value = false;
  }
}

/** 关闭验证弹窗：销毁 SDK 实例（轮询若在进行则照常跑到非 REQUIRED 收工） */
function closeModal() {
  modalOpen.value = false;
  destroySdk();
}

onMounted(() => {
  const sumsubStatus = onboarding.guide.sumsubStatus;
  status.value = kycStatusToSumsub(sumsubStatus);
  // /guide 权威态已推进出 REQUIRED：清掉空窗期「已提交」标记，避免刷新后继续乐观展示审核中。
  if (sumsubStatus !== 'REQUIRED') {
    kyb.setSumsubSubmitted(false);
    return;
  }
  // 有 applicant，或仅有本地提交标记但 webhook/applicant 尚未落库：续轮抓取 /guide 最新状态。
  if (hasApplicant.value || kyb.sumsubSubmitted) {
    startPoll();
  }
});

onBeforeUnmount(() => {
  unmounted = true;
  stopPoll();
  destroySdk();
});
</script>

<template>
  <div class="border-border rounded-lg border p-5">
    <div class="flex items-center justify-between gap-4">
      <div>
        <div class="text-foreground text-sm font-bold">
          {{ $t('kyb.verify.statusLabel') }}
        </div>
        <div class="text-muted-foreground mt-0.5 text-xs">
          {{ $t('kyb.verify.provider') }}: Sumsub
        </div>
      </div>
      <span v-if="statusBadge" :class="statusBadge.class">
        {{ statusBadge.text }}
      </span>
    </div>

    <div v-if="canStart && !modalOpen" class="mt-4 flex flex-wrap gap-2">
      <Button type="primary" :loading="launching" @click="start">
        {{
          status === 'not_started'
            ? $t('kyb.verify.start')
            : $t('kyb.verify.restart')
        }}
      </Button>
    </div>

    <!-- Sumsub 验证弹窗：SDK 在弹窗内拉起，关闭走 closeModal 销毁实例。
         force-render 让容器常驻 DOM，保证 start() 拉起时 containerRef 已就绪，
         否则容器未挂载会令 mountSdk 静默 return、弹窗空白。 -->
    <Modal
      :open="modalOpen"
      :footer="null"
      :width="720"
      :z-index="2100"
      centered
      force-render
      :mask-closable="false"
      @cancel="closeModal"
    >
      <!-- 标题留空但占位：撑起标题栏高度，避免右上角关闭按钮塌陷错位 -->
      <template #title><span class="block h-2"></span></template>
      <div
        ref="containerRef"
        class="border-border/60 min-h-[600px] rounded-md border"
      ></div>
    </Modal>
  </div>

  <!-- 身份信息卡：与「状态」卡同级的独立卡片。/guide 回传身份信息即展示，证件号明文不脱敏。 -->
  <div v-if="identity" class="border-border mt-5 rounded-lg border p-5">
    <div class="text-foreground mb-4 text-sm font-bold">
      {{ $t('kyb.verify.identity.title') }}
    </div>
    <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <div
        v-for="(row, idx) in identityRows"
        :key="row[0] + idx"
        class="border-border rounded-lg border px-4 py-3"
      >
        <div class="text-muted-foreground text-xs">{{ row[0] }}</div>
        <div class="text-foreground mt-1 break-all text-sm font-semibold">
          {{ row[1] }}
        </div>
      </div>
    </div>
  </div>
</template>

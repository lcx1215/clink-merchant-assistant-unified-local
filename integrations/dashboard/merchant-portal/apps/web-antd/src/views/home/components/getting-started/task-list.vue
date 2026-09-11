<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';

import { Button, message } from 'ant-design-vue';

import { $t } from '#/locales';
import { useOnboardingStore } from '#/store/onboarding';

import AiPromptCard from './ai-prompt-card.vue';
import ProductChoice from './product-choice.vue';
import TestCheckoutAction from './test-checkout-action.vue';

const onboarding = useOnboardingStore();
const router = useRouter();

// UAT 专属交互（测试 checkoutUrl 两态按钮）显隐；生产环境不渲染。
const isSandbox = import.meta.env.MODE !== 'production';

// 合并态（含 sumsub）：开户认证任务的完成判定与单一状态徽标都用它
const authStatus = computed(() => onboarding.authStatus);

// 全部完成且已认证通过 → 列表底部展示「完成」行
const canComplete = computed(() => onboarding.canComplete);
// 简易开户商户：完成描述里的「收款」改为「提现」（简易分支主打提现，不涉收款接入）
const allDoneHintKey = computed(() =>
  onboarding.isSimple
    ? 'getting-started.allDoneHintSimple'
    : 'getting-started.allDoneHint',
);
// 「完成」按钮 loading 态
const completing = ref(false);

/** 点击「完成」：写回后端 guideCompleted=true，成功后面板与 Quickstart 隐藏 */
async function onComplete() {
  completing.value = true;
  try {
    await onboarding.completeGuide();
    message.success($t('getting-started.completeSuccess'));
    // 面板靠 guideCompleted 响应式隐藏即可；/settings 显隐已改由开户认证状态驱动
    // （settingsLocked = showGuide && authStatus!==VERIFIED），不再需要在此整页重载。
  } catch (error) {
    console.error('上线指引：标记完成失败', error);
    message.error($t('getting-started.completeFailed'));
  } finally {
    completing.value = false;
  }
}

/** 头部行展示的 meta 标签 */
interface TaskMetaTag {
  /** 标签文案 */
  label: string;
  /** 是否为「必填」类强调标签（橙色） */
  emphasis?: boolean;
}

/**
 * 开户认证任务状态种类（仅 kyb 任务有）：reviewing 审核中（琥珀）/ rejected 审核未通过（红）。
 * 已合并 sumsub 与 kyc：身份验证不再单列徽标，sumsub 的 RETRY / ERROR / REJECTED 一并归入
 * 「审核未通过」。
 */
type TaskStatusKind = 'rejected' | 'reviewing';

interface TaskMeta {
  key: 'devsetup' | 'kyb' | 'product';
  /** 是否已完成 */
  done: boolean;
  /** 状态种类（仅开户认证任务有；无值即普通待办） */
  statusKind?: TaskStatusKind;
  /** 标题后状态徽标文案（有 statusKind 时同步给出） */
  statusLabel?: string;
  /** 头部行右侧 meta 标签 */
  meta: TaskMetaTag[];
}

/**
 * 开户认证单一状态徽标，来自合并态 authStatus（含 sumsub）：仅展示「审核中 / 审核未通过」两种。
 * VERIFIED 走完成态（圆圈打勾，不出徽标）、REQUIRED 未开始不出徽标；
 * REVIEW→审核中（琥珀），REJECTED / RETRY / ERROR→审核未通过（红）。
 */
const authBadge = computed<{ kind?: TaskStatusKind; label?: string }>(() => {
  switch (authStatus.value) {
    case 'ERROR':
    case 'REJECTED':
    case 'RETRY': {
      return {
        kind: 'rejected',
        label: $t('getting-started.tasks.kyb.rejected'),
      };
    }
    case 'REVIEW': {
      return {
        kind: 'reviewing',
        label: $t('getting-started.tasks.kyb.reviewing'),
      };
    }
    default: {
      return {};
    }
  }
});

const tasks = computed<TaskMeta[]>(() => {
  const kybTask: TaskMeta = {
    key: 'kyb',
    done: authStatus.value === 'VERIFIED',
    statusKind: authBadge.value.kind,
    statusLabel: authBadge.value.label,
    meta: [
      { label: $t('getting-started.tasks.kyb.metaTime') },
      { label: $t('getting-started.tasks.kyb.metaAccountType') },
      {
        label: $t('getting-started.tasks.kyb.metaReview'),
        emphasis: true,
      },
    ],
  };
  // 简易开户：上线指引只有开户认证一步（后两步默认完成、不展示）
  if (onboarding.guide.productionSimpleOnboarding) {
    return [kybTask];
  }
  return [
    kybTask,
    {
      key: 'product',
      done: onboarding.productDone,
      meta: [
        { label: $t('getting-started.tasks.product.metaTime') },
        { label: $t('getting-started.tasks.product.metaType') },
      ],
    },
    {
      key: 'devsetup',
      done: onboarding.devsetupDone,
      meta: [
        { label: $t('getting-started.tasks.devsetup.metaTime') },
        { label: $t('getting-started.tasks.devsetup.metaType') },
      ],
    },
  ];
});

/**
 * 第一个待办项下标（既非完成也非审核中；被拒 / 需重试仍算待办，需用户处理）。
 * 用于「无展开项时」决定哪一项为 active 高亮。
 */
const firstPendingIndex = computed(() =>
  tasks.value.findIndex((t) => !t.done && t.statusKind !== 'reviewing'),
);

/**
 * 默认展开规则：展开第一个未完成的任务（done 为 false 即算待办，含审核中 / 被拒等任何非完成态）；
 * 全部完成则收起，不默认展开。用户一旦手动点过手风琴，则以用户选择为准（含手动全部收起），不再自动跟随。
 */
const userTouched = ref(false);
const defaultExpanded = computed<null | string>(
  () => tasks.value.find((t) => !t.done)?.key ?? null,
);
const expanded = computed<null | string>(() =>
  userTouched.value ? onboarding.current.gsExpanded : defaultExpanded.value,
);

/**
 * 某项是否为 active（当前应高亮的待办项），对齐原型逻辑：
 * 待办项在「它是当前展开项」或「无任何展开项且它是第一个待办」时高亮。
 */
function isActive(task: TaskMeta, idx: number): boolean {
  if (task.done || task.statusKind === 'reviewing') {
    return false;
  }
  if (expanded.value === task.key) {
    return true;
  }
  return expanded.value === null && idx === firstPendingIndex.value;
}

function toggleExpand(key: string) {
  // 先抓翻转前的显示值：userTouched 置 true 会让 expanded 的取值源从 defaultExpanded
  // 切到 store.gsExpanded，若先置位再读 expanded 会读到旧值，导致首次点击判定错误
  const cur = expanded.value;
  // 首次手动操作后，展开态以用户选择为准，不再自动跟随完成进度
  userTouched.value = true;
  onboarding.setGsExpanded(cur === key ? null : key);
}

/** 第三步前置条件不满足时，直接收起第三步并展开产品方向选择。 */
function goProductStep() {
  userTouched.value = true;
  onboarding.setGsExpanded('product');
}

/** 进入开户认证向导（产品 / 测试支付改为文案内链接跳转，见模板） */
function goKyb() {
  router.push('/kyb');
}
</script>

<template>
  <!-- 统一列表容器：圆角描边 + 内部分隔线（对齐原型 .gs-list） -->
  <div
    class="border-border bg-card overflow-hidden rounded-xl border shadow-sm"
  >
    <div
      v-for="(task, idx) in tasks"
      :key="task.key"
      class="border-border border-b last:border-b-0"
    >
      <!-- 任务头 -->
      <button
        type="button"
        class="hover:bg-muted/40 flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors"
        :class="{ 'bg-muted/40': expanded === task.key }"
        @click="toggleExpand(task.key)"
      >
        <!-- 序号 / 状态圆圈：完成 / 审核中 / 被拒 / 需重试·异常 / active / 待办 -->
        <span
          class="flex size-6 shrink-0 items-center justify-center rounded-full border-[1.5px] text-xs font-semibold transition-all"
          :class="
            task.done
              ? 'border-green-500 bg-green-500 text-white'
              : task.statusKind === 'reviewing'
                ? 'border-primary bg-card text-primary animate-pulse'
                : task.statusKind === 'rejected'
                  ? 'border-destructive bg-card text-destructive'
                  : isActive(task, idx)
                    ? 'border-primary text-primary'
                    : 'text-muted-foreground border-[#c5cdd9]'
          "
        >
          <template v-if="task.done">✓</template>
          <template v-else-if="task.statusKind === 'reviewing'">⌛</template>
          <template v-else-if="task.statusKind === 'rejected'">✕</template>
          <template v-else>{{ idx + 1 }}</template>
        </span>

        <!-- 标题（+ 审核中标签） -->
        <span class="flex-1">
          <span
            class="text-sm font-semibold"
            :class="task.done ? 'text-muted-foreground' : 'text-foreground'"
          >
            {{ $t(`getting-started.tasks.${task.key}.title`) }}
          </span>
          <!-- 开户认证单一状态徽标（已合并 sumsub + kyc）：审核中 / 审核未通过 -->
          <span
            v-if="task.statusLabel"
            class="ml-2 rounded-full px-2 py-0.5 text-[11px] font-medium"
            :class="
              task.statusKind === 'reviewing'
                ? 'bg-amber-100 text-amber-700'
                : 'bg-destructive/10 text-destructive'
            "
          >
            {{ task.statusLabel }}
          </span>
        </span>

        <!-- meta 标签组（始终可见，移到头部右侧） -->
        <span class="hidden items-center gap-2.5 sm:flex">
          <template v-for="(tag, i) in task.meta" :key="i">
            <span v-if="i > 0" class="bg-border h-3 w-px"></span>
            <span
              class="text-xs"
              :class="
                tag.emphasis
                  ? 'text-primary font-semibold'
                  : 'text-muted-foreground'
              "
            >
              {{ tag.label }}
            </span>
          </template>
        </span>

        <!-- caret：展开旋转 180° -->
        <span
          class="text-muted-foreground shrink-0 text-[11px] transition-transform"
          :class="{ 'rotate-180': expanded === task.key }"
        >
          ▾
        </span>
      </button>

      <!-- 任务展开区 -->
      <div
        v-if="expanded === task.key"
        class="border-border/60 border-t px-4 py-3.5 pl-14"
      >
        <!-- KYB -->
        <template v-if="task.key === 'kyb'">
          <p class="text-muted-foreground mb-3 text-xs leading-relaxed">
            {{
              task.statusKind === 'rejected'
                ? $t('getting-started.tasks.kyb.rejectedLead')
                : $t('getting-started.tasks.kyb.lead')
            }}
          </p>
          <!-- 完成结果绿框：仅开户认证已通过时展示，置于描述下方、按钮上方（对齐原型） -->
          <div
            v-if="task.done"
            class="mb-3 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-xs leading-relaxed"
          >
            <span class="font-semibold text-green-700">
              {{ $t('getting-started.successMarkerLabel') }}
            </span>
            <span class="text-green-800">
              {{ $t('getting-started.tasks.kyb.successMarker') }}
            </span>
          </div>

          <Button v-if="task.done" type="default" disabled size="small">
            {{ $t('getting-started.tasks.kyb.actionDone') }}
          </Button>
          <Button v-else type="primary" size="small" @click="goKyb">
            {{
              task.statusKind === 'reviewing'
                ? $t('getting-started.tasks.kyb.actionView')
                : task.statusKind === 'rejected'
                  ? $t('getting-started.tasks.kyb.actionReapply')
                  : $t('getting-started.tasks.kyb.actionStart')
            }}
          </Button>
        </template>

        <!-- product：双方案卡片单选 + UAT 提交（详见 ProductChoice） -->
        <template v-else-if="task.key === 'product'">
          <ProductChoice :done="task.done" />
        </template>

        <!-- devsetup：4 条检查点 + UAT checkoutUrl 两态 -->
        <template v-else>
          <p class="text-muted-foreground mb-2 text-xs leading-relaxed">
            {{ $t('getting-started.tasks.devsetup.lead') }}
          </p>
          <ol
            class="text-muted-foreground mb-3 list-decimal space-y-1 pl-4 text-xs leading-relaxed"
          >
            <li>
              <i18n-t keypath="getting-started.tasks.devsetup.check1">
                <template #link>
                  <RouterLink
                    to="/developers?tab=apiKeys"
                    class="text-primary font-medium hover:underline"
                  >
                    {{ $t('getting-started.tasks.devsetup.check1Link') }}
                  </RouterLink>
                </template>
              </i18n-t>
            </li>
            <li>
              <i18n-t keypath="getting-started.tasks.devsetup.check2">
                <template #link>
                  <RouterLink
                    to="/developers?tab=webhooks"
                    class="text-primary font-medium hover:underline"
                  >
                    {{ $t('getting-started.tasks.devsetup.check2Link') }}
                  </RouterLink>
                </template>
              </i18n-t>
            </li>
            <li>
              {{ $t('getting-started.tasks.devsetup.check3') }}
              <!-- 生成/打开测试 checkoutUrl 挂在 Checkout Session 检查点下、支付验证之上（对齐原型）。
                   生成即置第三步 done，但本会话已生成 checkoutUrl 时须保留组件——否则「打开测试收银台」
                   按钮随组件一起卸载，用户点不到刚生成的入口。仅在 done 且本会话无 url 时才隐藏（改由下方完成绿框收口）。 -->
              <TestCheckoutAction
                v-if="isSandbox && (!task.done || onboarding.checkoutUrl)"
                class="mt-2"
                @go-product="goProductStep"
              />
            </li>
            <li>{{ $t('getting-started.tasks.devsetup.check4') }}</li>
          </ol>

          <div
            v-if="task.done"
            class="mb-3 flex items-start gap-2 rounded-lg border border-green-200 bg-green-50 px-3 py-2.5 text-xs leading-relaxed"
          >
            <span class="font-semibold text-green-700">
              {{ $t('getting-started.successMarkerLabel') }}
            </span>
            <span class="text-green-800">
              {{ $t('getting-started.tasks.devsetup.successMarker') }}
            </span>
          </div>

          <AiPromptCard class="mb-3" />
        </template>
      </div>
    </div>

    <!-- 完成行：全部完成且认证通过后出现在列表底部；点击写回后端，面板与 Quickstart 隐藏 -->
    <div
      v-if="canComplete"
      class="bg-muted/30 flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3.5"
    >
      <span
        class="rounded-full bg-green-100 px-2.5 py-0.5 text-xs font-semibold text-green-700"
      >
        ✓ {{ $t('getting-started.allStepsCompleted') }}
      </span>
      <span class="text-muted-foreground flex-1 text-xs">
        {{ $t(allDoneHintKey) }}
      </span>
      <Button
        type="primary"
        size="small"
        :loading="completing"
        @click="onComplete"
      >
        {{ $t('getting-started.complete') }}
      </Button>
    </div>
  </div>
</template>

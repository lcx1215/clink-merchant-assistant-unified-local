import type { TourStep } from './steps';

/**
 * 新手引导 Tour 控制器（模块级单例状态）。
 *
 * Home 通过 startTour() 触发，挂载在 body 的 <MerchantTour> 浮层订阅这里的响应式状态渲染。
 * 单例的原因：浮层只挂一次，触发点与渲染点解耦，靠共享 ref 通信。
 */
import { computed, nextTick, reactive, ref } from 'vue';

import { useDebounceFn, useEventListener } from '@vueuse/core';

import { $t } from '#/locales';
import { useOnboardingStore } from '#/store/onboarding';

import { TOUR_STEPS } from './steps';

/** 聚光灯矩形（视口坐标） */
interface SpotRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** 气泡定位 */
interface TipPos {
  left: number;
  top: number;
  /**
   * 气泡方位。'inner-right' 是 panel 步骤专用的运行时派生值（不在 TourStep.side 配置里）：
   * 气泡浮在大目标内部右侧空白，而非贴目标外侧——避免面板超视口时无处安放、回拉盖住内容。
   */
  side: 'bottom' | 'inner-right' | 'left' | 'right' | 'top';
  ready: boolean;
}

const visible = ref(false);
const finishVisible = ref(false);
const cursor = ref(0);
const spot = reactive<SpotRect>({ left: 0, top: 0, width: 0, height: 0 });
const tip = reactive<TipPos>({ left: 0, top: 0, side: 'right', ready: false });

/** 上线指引面板锚点（第 6 步未完成分支：聚光灯圈整个面板） */
const ONBOARDING_PANEL_SELECTOR = '[data-tour-anchor="onboarding-panel"]';
/** 上线指引步骤区锚点（第 6 步 inner-right 气泡垂直对齐到此，与步骤齐平） */
const ONBOARDING_TASKS_SELECTOR = '[data-tour-anchor="onboarding-tasks"]';
const TIP_WIDTH = 320;
const TIP_OFFSET = 16;
/** inner-right 气泡距面板右内边缘的留白 */
const TIP_INNER_PAD = 24;

/** 非 finish 的内容步骤（用于进度 n/N） */
const contentSteps = TOUR_STEPS.filter((s) => s.targetType !== 'finish');

/** Tour 是否已启动（幂等守卫，防反复进出 Home 重复 start / 叠加监听） */
let active = false;
/** 等菜单渲染的轮询定时器句柄（close 时清理，防卸载后空跑） */
let startTimer: null | ReturnType<typeof setTimeout> = null;
/** resize/scroll 监听的停止函数（useEventListener 返回），close 时统一调用 */
let stopListeners: Array<() => void> = [];
/** 当前步已解析的高亮目标，reposition 直接复用、避免重复 DOM 查询 */
let currentEls: HTMLElement[] = [];
/** 本次 Tour 是否已写回后端，防止多次点 × / 完成重复调接口 */
let marked = false;

/** 当前步骤 */
const currentStep = computed<TourStep | undefined>(
  () => TOUR_STEPS[cursor.value],
);

/**
 * 第 6 步条件分支：上线指引未完成时 Settings 菜单隐藏，改成锚定上线指引面板的提示。
 * 返回该步骤实际生效的「内容 id + 目标类型」。
 */
function resolveStepMode(step: TourStep): {
  contentId: string;
  side?: TipPos['side'];
  targetType: TourStep['targetType'];
} {
  if (step.conditional === 'settings') {
    const onboarding = useOnboardingStore();
    if (onboarding.settingsLocked) {
      // 面板是整宽且可能超视口的大元素：气泡贴外侧/下方都会被视口回拉、盖住步骤。
      // 改 inner-right——浮在面板内部右侧空白区（步骤列表在左，右侧恒有空白），永不挡内容。
      return {
        contentId: 'settingsLocked',
        targetType: 'panel',
        side: 'inner-right',
      };
    }
  }
  return { contentId: step.id, targetType: step.targetType };
}

/** 当前步骤生效内容 id（驱动 i18n 文案） */
const currentContentId = computed(() =>
  currentStep.value ? resolveStepMode(currentStep.value).contentId : '',
);

/**
 * 标题 = 「菜单名 · 描述」。
 * 菜单名随语言切换、与侧边栏同源：单菜单步用 step.titleKey（menu.json），
 * catalog 等无 titleKey 的步用 tour.json 自带的 menu 字段（多个菜单名拼好的本地化串）。
 */
const tipTitle = computed(() => {
  const step = currentStep.value;
  const id = currentContentId.value;
  if (!step || !id) {
    return '';
  }
  const menu = step.titleKey ? $t(step.titleKey) : $t(`tour.steps.${id}.menu`);
  const subtitle = $t(`tour.steps.${id}.subtitle`);
  return `${menu} · ${subtitle}`;
});
const tipBody = computed(() =>
  currentContentId.value ? $t(`tour.steps.${currentContentId.value}.body`) : '',
);
// 欢迎条常驻每个内容步骤的气泡头部（气泡本就不在 finish 步渲染）
const welcomeText = computed(() => $t('tour.welcome'));

/** 进度：当前内容步骤序号 / 总内容步数 */
const progress = computed(() => {
  const step = currentStep.value;
  if (!step) {
    return { index: 0, total: contentSteps.length };
  }
  const idx = contentSteps.findIndex((s) => s.id === step.id);
  return { index: idx + 1, total: contentSteps.length };
});

const isFirst = computed(() => cursor.value === 0);
const isLast = computed(
  () =>
    contentSteps.findIndex((s) => s.id === currentStep.value?.id) ===
    contentSteps.length - 1,
);

/* ----------------------------- 目标解析 ----------------------------- */

/**
 * href 归一化为裸路由 path（与 steps.ts 的 path 同口径，可跨环境精确相等比较）：
 * - 去掉 hash 路由前缀(#) 与 query/hash 尾巴；
 * - 剥掉部署 base 前缀：history 模式下 <router-link> 渲染的 href 会 prepend
 *   import.meta.env.BASE_URL（如 staging 的 /staging/），不剥则 `/staging/customers`
 *   永远匹配不上 steps 里的 `/customers`，导致 leaf 退化到标题兜底、multi（无标题兜底）整步漏掉。
 *   dev/prod base 为 '/'（剥后为空）时该分支不生效，行为不变。
 */
function hrefToPath(href: string): string {
  const path = href.replace(/^#/, '').replace(/[#?].*$/, '');
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  if (base && path.startsWith(base)) {
    return path.slice(base.length) || '/';
  }
  return path;
}

/**
 * 按标题文本匹配菜单：精确相等优先，子串兜底。
 * 精确优先避免「设置」误命中「高级设置」；子串兜底容忍 Developers 带「Skills」徽标这类尾巴。
 */
function findByTitle(titleKey: string, selector: string): HTMLElement | null {
  const title = $t(titleKey).replaceAll(/\s+/g, '');
  if (!title) {
    return null;
  }
  const nodes = document.querySelectorAll<HTMLElement>(selector);
  let fallback: HTMLElement | null = null;
  for (const node of nodes) {
    const text = node.textContent?.replaceAll(/\s+/g, '') ?? '';
    if (text === title) {
      return node;
    }
    if (!fallback && text.includes(title)) {
      fallback = node;
    }
  }
  return fallback;
}

/** 叶子菜单：按完整路由 path 相等匹配优先，标题文本兜底 */
function findLeaf(path?: string, titleKey?: string): HTMLElement | null {
  if (path) {
    const anchors =
      document.querySelectorAll<HTMLElement>('a[role="menuitem"]');
    for (const a of anchors) {
      // 完整路径相等，避免 href$= 后缀误命中 /x/customers 之类更长路由
      if (hrefToPath(a.getAttribute('href') ?? '') === path) {
        return a;
      }
    }
  }
  if (titleKey) {
    return findByTitle(titleKey, 'a[role="menuitem"]');
  }
  return null;
}

/** 分组表头：按标题文本匹配 SubMenu 表头（命名空间无关，*sub-menu-content） */
function findGroup(titleKey?: string): HTMLElement | null {
  if (!titleKey) {
    return null;
  }
  return findByTitle(titleKey, '[class*="sub-menu-content"]');
}

/** 解析当前步骤的高亮目标（可能多个，求并集） */
function resolveTargets(step: TourStep): HTMLElement[] {
  const mode = resolveStepMode(step);
  switch (mode.targetType) {
    case 'group': {
      const el = findGroup(step.titleKey);
      return el ? [el] : [];
    }
    case 'leaf': {
      const el = findLeaf(step.path, step.titleKey);
      return el ? [el] : [];
    }
    case 'multi': {
      const els: HTMLElement[] = [];
      for (const p of step.paths ?? []) {
        const el = findLeaf(p);
        if (el) {
          els.push(el);
        }
      }
      return els;
    }
    case 'panel': {
      const el = document.querySelector<HTMLElement>(ONBOARDING_PANEL_SELECTOR);
      return el ? [el] : [];
    }
    default: {
      return [];
    }
  }
}

/** 多个元素的并集矩形 */
function unionRect(els: HTMLElement[]): SpotRect {
  let l = Infinity;
  let t = Infinity;
  let r = -Infinity;
  let b = -Infinity;
  for (const el of els) {
    const rc = el.getBoundingClientRect();
    l = Math.min(l, rc.left);
    t = Math.min(t, rc.top);
    r = Math.max(r, rc.right);
    b = Math.max(b, rc.bottom);
  }
  return { left: l, top: t, width: r - l, height: b - t };
}

/* ----------------------------- 定位 ----------------------------- */

/** 把聚光灯与气泡定位到目标（移植原型 placeTour） */
function place(els: HTMLElement[], step: TourStep) {
  const rect = unionRect(els);
  const pad = step.padding ?? 4;
  spot.left = rect.left - pad;
  spot.top = rect.top - pad;
  spot.width = rect.width + pad * 2;
  spot.height = rect.height + pad * 2;

  // 方位优先取条件分支（如 panel 强制 bottom），否则用步骤配置
  const side = resolveStepMode(step).side ?? step.side ?? 'right';
  tip.side = side;
  tip.ready = false;

  // 等气泡渲染后量高度再定位，避免跳动
  void nextTick(() => {
    requestAnimationFrame(() => {
      // 落地前若已被关闭（用户秒点 ×），不再写定位状态，避免污染下一轮
      if (!visible.value) {
        return;
      }
      const tipEl = document.querySelector<HTMLElement>('[data-tour-tip]');
      const tipH = tipEl?.getBoundingClientRect().height ?? 0;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let left = 0;
      let top = 0;
      switch (side) {
        case 'bottom': {
          left = rect.left;
          top = rect.top + rect.height + TIP_OFFSET;

          break;
        }
        // 面板内部右侧：水平贴面板右内边缘，垂直对齐步骤区顶部（与步骤齐平）
        case 'inner-right': {
          left = rect.left + rect.width - TIP_WIDTH - TIP_INNER_PAD;
          const tasksEl = document.querySelector<HTMLElement>(
            ONBOARDING_TASKS_SELECTOR,
          );
          top = tasksEl
            ? tasksEl.getBoundingClientRect().top
            : rect.top + TIP_INNER_PAD;

          break;
        }
        case 'left': {
          left = rect.left - TIP_WIDTH - TIP_OFFSET;
          top = rect.top + rect.height / 2 - 28;

          break;
        }
        case 'right': {
          left = rect.left + rect.width + TIP_OFFSET;
          top = rect.top + rect.height / 2 - 28;

          break;
        }
        default: {
          left = rect.left;
          top = rect.top - tipH - TIP_OFFSET;
        }
      }
      tip.left = Math.max(12, Math.min(left, vw - TIP_WIDTH - 12));
      tip.top = Math.max(12, Math.min(top, vh - tipH - 12));
      tip.ready = true;
    });
  });
}

/** 渲染当前步骤；目标缺失则自动跳过 */
function renderStep() {
  const step = currentStep.value;
  if (!step) {
    close();
    return;
  }
  if (step.targetType === 'finish') {
    showFinish();
    return;
  }
  finishVisible.value = false;
  const els = resolveTargets(step);
  if (els.length === 0) {
    // 目标不存在（菜单未渲染 / 后端无此菜单）→ 跳过该步
    next();
    return;
  }
  currentEls = els;
  // 高亮前确保目标在视口内
  els[0]?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
  place(els, step);
  visible.value = true;
}

/* ----------------------------- 导航 ----------------------------- */

function startTour() {
  cursor.value = 0;
  finishVisible.value = false;
  renderStep();
}

function next() {
  cursor.value += 1;
  if (cursor.value >= TOUR_STEPS.length) {
    close();
    return;
  }
  renderStep();
}

function prev() {
  if (cursor.value === 0) {
    return;
  }
  cursor.value -= 1;
  renderStep();
}

function showFinish() {
  visible.value = false;
  finishVisible.value = true;
}

/**
 * 标记已展示（写回后端）；marked 守卫保证本次 Tour 只调一次接口。
 * 写回失败：store 已乐观置 showTours=false（本会话不再弹）；后端仍为 true 时下次登录会重弹，
 * 属可接受降级——故不放开 marked、不在已关闭的 UI 上空转重试。
 */
async function markShown() {
  if (marked) {
    return;
  }
  marked = true;
  try {
    await useOnboardingStore().markTourShown();
  } catch (error) {
    console.error('新手引导：标记完成失败', error);
  }
}

/** 跳过（× 或「跳过」）：先关 UI（移除按钮防连点）再写回 */
async function skip() {
  close();
  await markShown();
}

/** 完成弹窗「开始使用」：先关 UI 再写回 */
async function finish() {
  close();
  await markShown();
}

/** 关闭并清理全部副作用（监听 / 定时器 / 状态）；可在任意时刻幂等调用 */
function close() {
  active = false;
  marked = false;
  visible.value = false;
  finishVisible.value = false;
  tip.ready = false;
  currentEls = [];
  if (startTimer) {
    clearTimeout(startTimer);
    startTimer = null;
  }
  detachListeners();
}

/* ----------------------------- 重定位 ----------------------------- */

function reposition() {
  if (!visible.value) {
    return;
  }
  const step = currentStep.value;
  if (!step || step.targetType === 'finish') {
    return;
  }
  // 缓存节点可能因菜单重渲染（如 settingsLocked 变化）脱离文档，导致 rect 全 0、聚光灯塌缩到左上角；
  // 检测到失联则重新解析当前步，否则复用缓存（getBoundingClientRect 实时读位，无需重查 DOM）
  if (currentEls.length === 0 || currentEls.some((el) => !el.isConnected)) {
    const els = resolveTargets(step);
    if (els.length === 0) {
      return;
    }
    currentEls = els;
  }
  place(currentEls, step);
}

/** resize / scroll 均走防抖，避免高频滚动每帧 place + 排队 rAF 造成卡顿 */
const repositionDebounced = useDebounceFn(reposition, 80);

function attachListeners() {
  if (stopListeners.length > 0) {
    return;
  }
  stopListeners = [
    useEventListener(window, 'resize', repositionDebounced),
    useEventListener(window, 'scroll', repositionDebounced, { capture: true }),
  ];
}

function detachListeners() {
  for (const stop of stopListeners) {
    stop();
  }
  stopListeners = [];
}

/** 轮询等侧边栏菜单出现后再开始；最多约 2s，避免固定延时在慢渲染时漏步 */
function scheduleStart() {
  let tries = 0;
  const tick = () => {
    startTimer = null;
    if (!active) {
      return;
    }
    if (document.querySelector('a[role="menuitem"]') || tries >= 20) {
      startTour();
      return;
    }
    tries += 1;
    startTimer = setTimeout(tick, 100);
  };
  tick();
}

/**
 * 启动 Tour。仅由 Home 在 showGuide && showTours 时调用。
 * active 幂等守卫：反复进出 Home / 重复触发不会叠加监听或重复弹。
 */
async function start() {
  if (active) {
    return;
  }
  active = true;
  await nextTick();
  // await 期间可能已被 close()（Home 卸载）——此时不再注册监听 / 起轮询，防泄漏
  if (!active) {
    return;
  }
  attachListeners();
  scheduleStart();
}

export function useTour() {
  return {
    // 状态
    visible,
    finishVisible,
    spot,
    tip,
    tipTitle,
    tipBody,
    welcomeText,
    progress,
    isFirst,
    isLast,
    // 控制
    start,
    next,
    prev,
    skip,
    finish,
    close,
  };
}

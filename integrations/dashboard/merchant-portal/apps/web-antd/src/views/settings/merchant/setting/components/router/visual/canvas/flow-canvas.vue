<script setup lang="ts">
import type {
  VisualAllocation,
  VisualRouteFlow,
} from '../../api/strategy-type';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';

import { CreditCardOutlined } from '@ant-design/icons-vue';

import { channelLogoFallbackText, resolveChannelLogo } from '../channel-logo';
import { visualNodeIcon } from '../visual-node-icon';
import { resolvePaymentMethodLogo } from './payment-method-logo';

const props = defineProps<{
  defaultRouteFallback?: boolean;
  flow: VisualRouteFlow;
  paymentMethodType: string;
}>();

const emit = defineEmits<{
  editAllocation: [];
  editConditions: [];
  editFailure: [index: number];
}>();

const allocation = computed(() => props.flow.allocation);
const hasAllocation = computed(() => allocation.value.length > 0);
const isDefaultRule = computed(() => props.defaultRouteFallback === true);
const paymentMethodLogo = computed(() =>
  resolvePaymentMethodLogo(props.paymentMethodType),
);
const zoom = ref(1);
const isPanning = ref(false);
const totalPercentage = computed(() =>
  allocation.value.reduce((sum, item) => sum + Number(item.percentage || 0), 0),
);

interface ConnectionPath {
  className: string;
  d: string;
}

interface NodeRect {
  bottom: number;
  cx: number;
  cy: number;
  left: number;
  right: number;
  top: number;
}

const canvasRef = ref<HTMLElement>();
const canvasWrapRef = ref<HTMLElement>();
const connectionPaths = ref<ConnectionPath[]>([]);
const panState = {
  pointerId: -1,
  scrollLeft: 0,
  scrollTop: 0,
  startX: 0,
  startY: 0,
};

const layout = {
  allocX: 760,
  allocationNodeHeight: 122,
  branchX: 1080,
  channelNodeHeight: 180,
  condX: 420,
  defaultAllocX: 360,
  defaultBranchX: 700,
  defaultEndEmptyX: 720,
  defaultEndX: 1550,
  defaultFailX: 1040,
  endNodeHeight: 100,
  endEmptyX: 1120,
  endX: 1930,
  failX: 1420,
  ifX: 335,
  minRowGap: 260,
  startX: 60,
  topDefaultY: 160,
  topY: 70,
};

const allocationX = computed(() =>
  isDefaultRule.value ? layout.defaultAllocX : layout.allocX,
);
const branchX = computed(() =>
  isDefaultRule.value ? layout.defaultBranchX : layout.branchX,
);
const failX = computed(() =>
  isDefaultRule.value ? layout.defaultFailX : layout.failX,
);
const canvasWidth = computed(() => {
  if (hasAllocation.value) {
    return isDefaultRule.value ? 1780 : 2140;
  }

  return isDefaultRule.value ? 960 : 1360;
});
const scaledCanvasWidth = computed(() => canvasWidth.value * zoom.value);
const branchStartY = computed(() =>
  isDefaultRule.value ? layout.topDefaultY : layout.topY,
);
const rowTops = computed(() => {
  let top = branchStartY.value;
  return allocation.value.map((item) => {
    const currentTop = top;
    top += rowHeight(item);
    return currentTop;
  });
});
const branchGroupCenterY = computed(() => {
  if (!hasAllocation.value) {
    return branchStartY.value + layout.allocationNodeHeight / 2;
  }

  const firstTop = rowTops.value[0] ?? branchStartY.value;
  const lastTop = rowTops.value[rowTops.value.length - 1] ?? firstTop;
  return (firstTop + lastTop + layout.channelNodeHeight) / 2;
});
const allocationTop = computed(() => {
  if (!hasAllocation.value) {
    return isDefaultRule.value ? layout.topDefaultY : layout.topY;
  }

  return Math.max(
    branchStartY.value,
    branchGroupCenterY.value - layout.allocationNodeHeight / 2,
  );
});
const canvasHeight = computed(() =>
  hasAllocation.value
    ? Math.max(
        620,
        allocationTop.value + layout.allocationNodeHeight + 120,
        (rowTops.value[rowTops.value.length - 1] ?? branchStartY.value) +
          rowHeight(
            allocation.value[allocation.value.length - 1] ?? undefined,
          ) +
          120,
      )
    : 620,
);
const scaledCanvasHeight = computed(() => canvasHeight.value * zoom.value);
const endX = computed(() => {
  if (hasAllocation.value) {
    return isDefaultRule.value ? layout.defaultEndX : layout.endX;
  }

  return isDefaultRule.value ? layout.defaultEndEmptyX : layout.endEmptyX;
});
const endY = computed(() => {
  if (!hasAllocation.value) {
    return layout.topY + 56;
  }
  return branchGroupCenterY.value - layout.endNodeHeight / 2;
});

function rowHeight(item?: VisualAllocation) {
  if (!item) {
    return layout.minRowGap;
  }
  const fallbackCount = fallbackAllocation(item).length;
  if (
    !['error-codes', 'smart-retry'].includes(item.failureStrategy?.type || '')
  ) {
    return layout.minRowGap;
  }
  return Math.max(layout.minRowGap, 230 + fallbackCount * 48);
}

function elbowPath(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  midX = x1 + (x2 - x1) / 2,
) {
  if (Math.abs(y1 - y2) < 4) {
    return `M ${x1} ${y1} L ${x2} ${y1}`;
  }
  if (Math.abs(x1 - x2) < 4) {
    return `M ${x1} ${y1} L ${x2} ${y2}`;
  }

  const sx = x2 >= x1 ? 1 : -1;
  const sy = y1 < y2 ? 1 : -1;
  const r = Math.max(
    1,
    Math.min(
      10,
      Math.abs(midX - x1) / 2,
      Math.abs(x2 - midX) / 2,
      Math.abs(y2 - y1) / 2,
    ),
  );
  return [
    `M ${x1} ${y1}`,
    `L ${midX - sx * r} ${y1}`,
    `Q ${midX} ${y1} ${midX} ${y1 + sy * r}`,
    `L ${midX} ${y2 - sy * r}`,
    `Q ${midX} ${y2} ${midX + sx * r} ${y2}`,
    `L ${x2} ${y2}`,
  ].join(' ');
}

function getNodeRect(selector: string): NodeRect | undefined {
  const canvas = canvasRef.value;
  const element = canvas?.querySelector(selector);
  if (!canvas || !element) {
    return;
  }

  const canvasRect = canvas.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  const scale = zoom.value || 1;
  return {
    bottom: (elementRect.bottom - canvasRect.top) / scale,
    cx: (elementRect.left - canvasRect.left + elementRect.width / 2) / scale,
    cy: (elementRect.top - canvasRect.top + elementRect.height / 2) / scale,
    left: (elementRect.left - canvasRect.left) / scale,
    right: (elementRect.right - canvasRect.left) / scale,
    top: (elementRect.top - canvasRect.top) / scale,
  };
}

function pushPath(
  paths: ConnectionPath[],
  from: { x: number; y: number },
  to: { x: number; y: number },
  className = 'main',
  midX?: number,
) {
  paths.push({
    className,
    d: elbowPath(from.x, from.y, to.x, to.y, midX),
  });
}

async function renderConnections() {
  await nextTick();

  const paths: ConnectionPath[] = [];
  const start = getNodeRect('[data-node="start"]');
  const allocationNode = getNodeRect('[data-node="allocation"]');
  const end = getNodeRect('[data-node="end"]');

  if (isDefaultRule.value) {
    if (start && allocationNode) {
      pushPath(
        paths,
        { x: start.right, y: start.cy },
        { x: allocationNode.left, y: allocationNode.cy },
      );
    }
  } else {
    const ifNode = getNodeRect('[data-node="if"]');
    const conditions = getNodeRect('[data-node="conditions"]');

    if (start && ifNode) {
      pushPath(
        paths,
        { x: start.right, y: start.cy },
        { x: ifNode.left, y: ifNode.cy },
      );
    }
    if (ifNode && conditions) {
      pushPath(
        paths,
        { x: ifNode.right, y: ifNode.cy },
        { x: conditions.left, y: conditions.cy },
      );
    }
    if (conditions && allocationNode) {
      pushPath(
        paths,
        { x: conditions.right, y: conditions.cy },
        { x: allocationNode.left, y: allocationNode.cy },
      );
    }
  }

  if (allocationNode && allocation.value.length > 0) {
    allocation.value.forEach((_, index) => {
      const channel = getNodeRect(`[data-node="channel-${index}"]`);
      if (!channel) {
        return;
      }
      pushPath(
        paths,
        { x: allocationNode.right, y: allocationNode.cy },
        { x: channel.left, y: channel.cy },
      );

      const failed = getNodeRect(
        `[data-node="channel-${index}"] .ch-result.fail`,
      );
      const failure = getNodeRect(`[data-node="failure-${index}"]`);
      if (failed && failure) {
        pushPath(
          paths,
          { x: failed.right, y: failed.cy },
          { x: failure.left, y: failure.cy },
          'warn',
        );
      }
      if (failure && end) {
        pushPath(
          paths,
          { x: failure.right, y: failure.cy },
          { x: end.left, y: end.cy },
        );
      }
    });
  } else if (allocationNode && end) {
    pushPath(
      paths,
      { x: allocationNode.right, y: allocationNode.cy },
      { x: end.left, y: end.cy },
    );
  }

  connectionPaths.value = paths;
}

watch(
  () => props.flow,
  () => {
    void renderConnections();
  },
  { deep: true, immediate: true },
);

watch(zoom, () => {
  void renderConnections();
});

onMounted(() => {
  void renderConnections();
  window.addEventListener('resize', renderConnections);
});

onBeforeUnmount(() => {
  window.removeEventListener('resize', renderConnections);
});

function channelInitial(
  item: Pick<VisualAllocation, 'channelAlias' | 'channelCode'>,
) {
  return channelLogoFallbackText(item.channelAlias, item.channelCode);
}

function channelLogoSrc(
  item: Pick<VisualAllocation, 'channelAlias' | 'channelCode'>,
) {
  return resolveChannelLogo(item.channelAlias, item.channelCode)?.src;
}

function channelLogoAlt(
  item: Pick<VisualAllocation, 'channelAlias' | 'channelCode'>,
) {
  return item.channelAlias || item.channelCode || 'Channel';
}

function failureTitle(item: VisualAllocation) {
  const type = item.failureStrategy?.type || 'none';
  if (type === 'smart-retry') {
    return 'Smart Retry';
  }
  if (type === 'error-codes') {
    return `${item.failureStrategy?.retryableInternalCodes?.length || 0} error codes`;
  }
  return 'No retry';
}

function fallbackAllocation(item: VisualAllocation) {
  return item.failureStrategy?.fallbackAllocation || [];
}

function setZoom(value: number) {
  const nextZoom = Math.min(1.5, Math.max(0.5, Number(value.toFixed(2))));
  zoom.value = nextZoom;
  return nextZoom;
}

function zoomIn() {
  setZoom(zoom.value + 0.1);
}

function zoomOut() {
  setZoom(zoom.value - 0.1);
}

function resetZoom() {
  setZoom(1);
}

function handleCanvasWheel(event: WheelEvent) {
  if (event.deltaY === 0) {
    return;
  }

  const wrap = canvasWrapRef.value;
  if (!wrap) {
    return;
  }

  const previousZoom = zoom.value;
  const nextZoom = setZoom(previousZoom + (event.deltaY < 0 ? 0.1 : -0.1));
  if (nextZoom === previousZoom) {
    return;
  }

  const wrapRect = wrap.getBoundingClientRect();
  const pointerX = event.clientX - wrapRect.left;
  const pointerY = event.clientY - wrapRect.top;
  const contentX = wrap.scrollLeft + pointerX;
  const contentY = wrap.scrollTop + pointerY;
  const zoomRatio = nextZoom / previousZoom;

  void nextTick(() => {
    wrap.scrollLeft = contentX * zoomRatio - pointerX;
    wrap.scrollTop = contentY * zoomRatio - pointerY;
  });
}

function isPanBlockedTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) {
    return false;
  }

  return Boolean(
    target.closest(
      '.zoom-toolbar, .fn, .fn-if, button, input, textarea, select, a, [role="button"]',
    ),
  );
}

function handleCanvasPointerDown(event: PointerEvent) {
  if (event.button !== 0 || isPanBlockedTarget(event.target)) {
    return;
  }

  const wrap = canvasWrapRef.value;
  if (!wrap) {
    return;
  }

  isPanning.value = true;
  panState.pointerId = event.pointerId;
  panState.startX = event.clientX;
  panState.startY = event.clientY;
  panState.scrollLeft = wrap.scrollLeft;
  panState.scrollTop = wrap.scrollTop;
  wrap.setPointerCapture(event.pointerId);
  event.preventDefault();
}

function handleCanvasPointerMove(event: PointerEvent) {
  const wrap = canvasWrapRef.value;
  if (!isPanning.value || !wrap || event.pointerId !== panState.pointerId) {
    return;
  }

  wrap.scrollLeft = panState.scrollLeft - (event.clientX - panState.startX);
  wrap.scrollTop = panState.scrollTop - (event.clientY - panState.startY);
}

function handleCanvasPointerEnd(event: PointerEvent) {
  const wrap = canvasWrapRef.value;
  if (!isPanning.value || event.pointerId !== panState.pointerId) {
    return;
  }

  if (wrap?.hasPointerCapture(event.pointerId)) {
    wrap.releasePointerCapture(event.pointerId);
  }
  isPanning.value = false;
  panState.pointerId = -1;
}
</script>

<template>
  <div
    ref="canvasWrapRef"
    class="canvas-wrap"
    :class="{ panning: isPanning }"
    @pointercancel="handleCanvasPointerEnd"
    @pointerdown="handleCanvasPointerDown"
    @pointermove="handleCanvasPointerMove"
    @pointerup="handleCanvasPointerEnd"
    @wheel.prevent="handleCanvasWheel"
  >
    <div class="zoom-toolbar">
      <button type="button" @click="zoomOut">-</button>
      <span>{{ Math.round(zoom * 100) }}%</span>
      <button type="button" @click="zoomIn">+</button>
      <button type="button" @click="resetZoom">Reset</button>
    </div>
    <div
      class="canvas-stage"
      :style="{
        height: `${scaledCanvasHeight}px`,
        width: `${scaledCanvasWidth}px`,
      }"
    >
      <div
        ref="canvasRef"
        class="canvas"
        :style="{
          height: `${canvasHeight}px`,
          transform: `scale(${zoom})`,
          width: `${canvasWidth}px`,
        }"
      >
        <svg
          class="canvas-svg"
          :height="canvasHeight"
          :viewBox="`0 0 ${canvasWidth} ${canvasHeight}`"
          :width="canvasWidth"
        >
          <path
            v-for="(path, index) in connectionPaths"
            :key="index"
            class="line"
            :class="[path.className]"
            :d="path.d"
          />
        </svg>

        <div
          class="fn fn-start"
          data-node="start"
          :style="{
            left: `${layout.startX}px`,
            top: `${allocationTop}px`,
          }"
        >
          <div class="fn-head">
            <span class="ico">{{ visualNodeIcon.start }}</span>
            <span class="ttl">Start</span>
          </div>
          <div class="method-bind">
            <CreditCardOutlined
              v-if="paymentMethodLogo?.type === 'card'"
              class="method-logo method-logo-card"
            />
            <img
              v-else-if="paymentMethodLogo?.type === 'image'"
              :alt="paymentMethodType"
              class="method-logo"
              :src="paymentMethodLogo.src"
            />
            <span>{{ paymentMethodType }}</span>
          </div>
        </div>

        <template v-if="!isDefaultRule">
          <div
            class="fn-if"
            data-node="if"
            :style="{ left: `${layout.ifX}px`, top: `${allocationTop + 33}px` }"
          >
            IF
          </div>

          <div
            class="fn fn-cond editable"
            data-node="conditions"
            role="button"
            :style="{ left: `${layout.condX}px`, top: `${allocationTop}px` }"
            tabindex="0"
            @click="emit('editConditions')"
            @keydown.enter="emit('editConditions')"
            @keydown.space.prevent="emit('editConditions')"
          >
            <div class="fn-head">
              <span class="ico">{{ visualNodeIcon.conditions }}</span>
              <span class="ttl">Conditions</span>
            </div>
            <div v-if="flow.conditions.length === 0" class="empty-line">
              No condition, always match
            </div>
            <div
              v-for="(condition, index) in flow.conditions"
              :key="`${condition.field}-${index}`"
              class="cond-attr"
            >
              <div class="cond-attr-head">
                <span class="field">{{ condition.field }}</span>
                <span class="op">{{ condition.operator }}</span>
              </div>
              <div class="vals">
                <span
                  v-for="value in condition.values"
                  :key="value"
                  class="val-pill"
                >
                  {{ value }}
                </span>
              </div>
            </div>
            <button
              class="add-attr-btn"
              type="button"
              @click.stop="emit('editConditions')"
            >
              + Add condition
            </button>
          </div>
        </template>

        <button
          class="fn fn-alloc"
          data-node="allocation"
          :class="{ empty: allocation.length === 0 }"
          :style="{
            left: `${allocationX}px`,
            top: `${allocationTop}px`,
          }"
          type="button"
          @click="emit('editAllocation')"
        >
          <div class="fn-head">
            <span class="ico">{{ visualNodeIcon.allocation }}</span>
            <span class="ttl">Channel allocation</span>
          </div>
          <template v-if="allocation.length > 0">
            <div class="alloc-summary">
              <span>{{ allocation.length }} channels configured</span>
              <strong>{{ totalPercentage }}%</strong>
            </div>
            <div
              class="alloc-total"
              :class="[totalPercentage === 100 ? 'ok' : 'err']"
            >
              <span>Total</span>
              <strong>{{ totalPercentage }}%</strong>
            </div>
          </template>
          <div v-else class="alloc-empty-state">
            <span class="alloc-empty-ico">{{ visualNodeIcon.allocation }}</span>
            <span class="alloc-empty-text">
              <strong>Add channels</strong>
              <span>Configure allocation first</span>
            </span>
          </div>
        </button>

        <template v-for="(item, index) in allocation" :key="item.channelAlias">
          <button
            class="fn fn-channel primary"
            :data-node="`channel-${index}`"
            :style="{
              left: `${branchX}px`,
              top: `${rowTops[index]}px`,
            }"
            type="button"
            @click="emit('editFailure', index)"
          >
            <div class="fn-head">
              <span
                class="ico ch-logo"
                :class="{ 'has-image': channelLogoSrc(item) }"
              >
                <img
                  v-if="channelLogoSrc(item)"
                  :alt="channelLogoAlt(item)"
                  :src="channelLogoSrc(item)"
                />
                <span v-else>{{ channelInitial(item) }}</span>
              </span>
              <span class="ttl">{{ item.channelAlias }}</span>
              <span class="pct-badge">{{ item.percentage }}%</span>
            </div>
            <div class="ch-result succ">
              <span class="res-ico">✓</span>
              <span class="res-name">Succeeded</span>
            </div>
            <div class="ch-result fail">
              <span class="res-ico">!</span>
              <span class="res-name">Failed</span>
            </div>
          </button>

          <button
            class="fn fn-fail"
            :class="[{ smart: item.failureStrategy?.type === 'smart-retry' }]"
            :data-node="`failure-${index}`"
            :style="{
              left: `${failX}px`,
              top: `${rowTops[index]}px`,
            }"
            type="button"
            @click="emit('editFailure', index)"
          >
            <div class="fn-head">
              <span class="ico">!</span>
              <span class="ttl">Failure handling</span>
              <span class="count-badge">{{ failureTitle(item) }}</span>
            </div>
            <template v-if="item.failureStrategy?.type === 'error-codes'">
              <div class="err-codes-box">
                <div class="err-codes-label">Retryable internal codes</div>
                <div class="fail-codes">
                  <span
                    v-for="code in item.failureStrategy.retryableInternalCodes"
                    :key="code"
                    class="code-pill"
                  >
                    {{ code }}
                  </span>
                </div>
              </div>
              <div
                v-if="fallbackAllocation(item).length > 0"
                class="fallback-box"
              >
                <div class="fallback-label">Retry to channels</div>
                <div
                  v-for="fallback in fallbackAllocation(item)"
                  :key="`${fallback.channelAlias}-${fallback.channelCode}`"
                  class="fallback-row"
                >
                  <span
                    class="fallback-logo"
                    :class="{ 'has-image': channelLogoSrc(fallback) }"
                  >
                    <img
                      v-if="channelLogoSrc(fallback)"
                      :alt="channelLogoAlt(fallback)"
                      :src="channelLogoSrc(fallback)"
                    />
                    <span v-else>{{ channelInitial(fallback) }}</span>
                  </span>
                  <span class="fallback-main">
                    <span class="fallback-name">{{
                      fallback.channelAlias
                    }}</span>
                    <span class="fallback-code">{{
                      fallback.channelCode
                    }}</span>
                  </span>
                  <span class="fallback-pct">{{ fallback.percentage }}%</span>
                </div>
              </div>
              <div v-else class="fallback-empty">
                No retry channel configured.
              </div>
            </template>
            <div
              v-else-if="item.failureStrategy?.type === 'smart-retry'"
              class="smart-info-box"
            >
              <div class="smart-title">
                <span class="si-ico">↻</span>
                <span class="si-text">Retry to selected channels</span>
              </div>
              <div
                v-if="fallbackAllocation(item).length > 0"
                class="smart-fallback-list"
              >
                <div
                  v-for="fallback in fallbackAllocation(item)"
                  :key="`${fallback.channelAlias}-${fallback.channelCode}`"
                  class="smart-fallback-row"
                >
                  <span
                    class="fallback-logo"
                    :class="{ 'has-image': channelLogoSrc(fallback) }"
                  >
                    <img
                      v-if="channelLogoSrc(fallback)"
                      :alt="channelLogoAlt(fallback)"
                      :src="channelLogoSrc(fallback)"
                    />
                    <span v-else>{{ channelInitial(fallback) }}</span>
                  </span>
                  <span class="fallback-main">
                    <span class="fallback-name">{{
                      fallback.channelAlias
                    }}</span>
                    <span class="fallback-code">{{
                      fallback.channelCode
                    }}</span>
                  </span>
                  <span class="fallback-pct">{{ fallback.percentage }}%</span>
                </div>
              </div>
              <div v-else class="fallback-empty">
                No Smart Retry channel configured.
              </div>
            </div>
            <div v-else class="empty-line">No fallback retry.</div>
          </button>
        </template>

        <div
          class="fn fn-end"
          data-node="end"
          :style="{
            left: `${endX}px`,
            top: `${isDefaultRule ? layout.topDefaultY + 4 : endY}px`,
          }"
        >
          <div class="fn-head">
            <span class="ico">{{ visualNodeIcon.completed }}</span>
            <span class="ttl">End</span>
          </div>
          <div class="empty-line">Return ordered route result</div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.canvas-wrap {
  position: relative;
  flex: 1;
  overflow: auto;
  cursor: grab;
  background:
    radial-gradient(circle, #e5e7eb 1px, transparent 1px) 0 0 / 16px 16px,
    #fafbfc;
}

.canvas-wrap.panning {
  cursor: grabbing;
  user-select: none;
}

.zoom-toolbar {
  position: sticky;
  top: 12px;
  left: 12px;
  z-index: 20;
  display: inline-flex;
  gap: 6px;
  align-items: center;
  margin: 12px;
  padding: 6px;
  border: 1px solid #e5e7eb;
  border-radius: 8px;
  background: rgb(255 255 255 / 92%);
  box-shadow: 0 4px 14px rgb(15 23 42 / 8%);
}

.zoom-toolbar button {
  min-width: 30px;
  height: 28px;
  padding: 0 10px;
  border: 1px solid #e5e7eb;
  border-radius: 6px;
  background: #fff;
  color: #475569;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.zoom-toolbar button:hover {
  border-color: #ff5e3a;
  color: #ff5e3a;
}

.zoom-toolbar span {
  min-width: 42px;
  color: #475569;
  font-size: 12px;
  font-weight: 600;
  text-align: center;
}

.canvas-stage {
  position: relative;
}

.canvas {
  box-sizing: border-box;
  position: relative;
  padding: 60px;
  transform-origin: 0 0;
}

.canvas-svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 1;
}

.line {
  fill: none;
  stroke: #cbd5e1;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.line.warn {
  stroke: #f59e0b;
  stroke-dasharray: 8 6;
}

.fn {
  box-sizing: border-box;
  position: absolute;
  z-index: 2;
  width: 240px;
  padding: 16px 18px;
  border: 1.5px solid #e5e7eb;
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 2px 8px rgb(15 23 42 / 4%);
  color: inherit;
  font: inherit;
  text-align: left;
  transition:
    box-shadow 0.2s ease,
    border-color 0.2s,
    transform 0.15s;
}

button.fn {
  cursor: pointer;
}

.fn.editable {
  cursor: pointer;
}

.fn:hover {
  border-color: #d1d5db;
  box-shadow: 0 8px 20px rgb(15 23 42 / 8%);
  transform: translateY(-1px);
}

.fn-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 12px;
}

.ico {
  display: flex;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-family: Arial, Helvetica, sans-serif;
  font-size: 13px;
  font-weight: 700;
}

.ttl {
  color: #1e293b;
  font-size: 14px;
  font-weight: 600;
}

.fn-start .ico,
.fn-end .ico {
  background: #10b981;
}

.method-bind {
  display: inline-flex;
  gap: 6px;
  align-items: center;
  min-height: 28px;
  padding: 4px 10px 4px 6px;
  border-radius: 6px;
  background: #eef2ff;
  color: #6b7280;
  font-size: 11px;
}

.method-logo {
  width: 20px;
  height: 20px;
  flex-shrink: 0;
  object-fit: contain;
}

.method-logo-card {
  color: #475569;
  font-size: 20px;
}

.fn-if {
  position: absolute;
  z-index: 3;
  display: flex;
  width: 42px;
  height: 42px;
  align-items: center;
  justify-content: center;
  border: 1.5px dashed #fda4af;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 0 0 4px rgb(253 164 175 / 15%);
  color: #e11d48;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.05em;
}

.fn-cond .ico {
  background: #7c3aed;
}

.cond-attr {
  margin-bottom: 8px;
  padding: 10px 12px;
  border: 1px solid #ececec;
  border-radius: 8px;
  background: #fafbfc;
}

.cond-attr-head {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 6px;
}

.field {
  color: #1e293b;
  font-size: 12.5px;
  font-weight: 600;
}

.op {
  color: #9ca3af;
  font-size: 11px;
}

.vals {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.val-pill {
  padding: 3px 10px;
  border: 1px solid #e5e7eb;
  border-radius: 100px;
  background: #fff;
  font-size: 11.5px;
}

.add-attr-btn {
  width: 100%;
  margin-top: 4px;
  padding: 8px 12px;
  border: 1px dashed #d1d5db;
  border-radius: 8px;
  background: #fff;
  color: #9ca3af;
  cursor: pointer;
  font: inherit;
  font-size: 12px;
}

.add-attr-btn:hover {
  border-color: #ff5e3a;
  background: #fff7f3;
  color: #ff5e3a;
}

.fn-alloc {
  width: 270px;
}

.fn-alloc.empty {
  min-height: 160px;
}

.fn-alloc .ico {
  background: #ff5e3a;
}

.alloc-item {
  display: flex;
  gap: 10px;
  align-items: center;
  margin-bottom: 6px;
  padding: 9px 12px;
  border: 1px solid #ececec;
  border-radius: 8px;
  background: #fafbfc;
}

.alloc-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 8px;
  padding: 10px 12px;
  border: 1px solid #fed7aa;
  border-radius: 8px;
  background: #fff7ed;
  color: #c2410c;
  font-size: 12px;
  font-weight: 600;
}

.alloc-empty-state {
  display: flex;
  gap: 10px;
  align-items: center;
  justify-content: center;
  min-height: 84px;
  margin-top: 8px;
  border: 1px dashed #fed7aa;
  border-radius: 10px;
  background: #fffaf3;
  color: #c2410c;
}

.alloc-empty-ico {
  display: flex;
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: #ffedd5;
  font-size: 18px;
  font-weight: 700;
}

.alloc-empty-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  font-size: 12px;
}

.alloc-empty-text strong {
  color: #9a3412;
  font-size: 13px;
}

.alloc-empty-text span {
  color: #c2410c;
}

.name {
  flex: 1;
  color: #1e293b;
  font-size: 12.5px;
  font-weight: 500;
}

.ch-logo {
  display: inline-flex;
  width: 32px;
  height: 28px;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: #4f46e5;
  color: #fff;
  font-size: 9px;
  font-weight: 700;
}

.ch-logo.has-image,
.fallback-logo.has-image {
  overflow: hidden;
  background: transparent;
}

.ch-logo.has-image img,
.fallback-logo.has-image img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.pct-badge {
  padding: 4px 12px;
  border: 1px solid #fed7aa;
  border-radius: 100px;
  background: #fff7ed;
  color: #c2410c;
  font-size: 11px;
  font-weight: 700;
}

.alloc-total {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
  padding: 6px 12px;
  border-radius: 6px;
  font-size: 11.5px;
}

.alloc-total.ok {
  background: #f0fdf4;
  color: #10b981;
}

.alloc-total.err {
  background: #fef2f2;
  color: #ef4444;
}

.fn-channel {
  overflow: hidden;
  background: linear-gradient(180deg, #fff 0%, #fafbfc 100%);
}

.fn-channel:hover {
  border-color: #ff5e3a;
  box-shadow: 0 8px 20px rgb(255 94 58 / 14%);
}

.fn-channel .fn-head {
  box-sizing: border-box;
  min-width: 0;
  margin: -16px -18px 12px;
  padding: 14px 18px;
  border-bottom: 1px solid #f1f3f5;
  background: linear-gradient(135deg, #fafbfc, #fff);
}

.fn-channel .ttl {
  display: -webkit-box;
  flex: 1 1 auto;
  min-width: 0;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-height: 1.25;
  overflow-wrap: anywhere;
  text-overflow: ellipsis;
}

.fn-channel .pct-badge {
  flex-shrink: 0;
}

.ch-result {
  display: flex;
  gap: 10px;
  align-items: center;
  min-height: 38px;
  margin-bottom: 8px;
  padding: 10px 14px;
  border-radius: 10px;
}

.ch-result.succ {
  border: 1px solid #bbf7d0;
  background: linear-gradient(135deg, #f0fdf4, #ecfdf5);
}

.ch-result.fail {
  border: 1px solid #fecaca;
  background: linear-gradient(135deg, #fef2f2, #fef1f5);
}

.res-ico {
  display: flex;
  width: 18px;
  height: 18px;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
}

.succ .res-ico {
  background: #10b981;
}

.fail .res-ico {
  background: #ef4444;
}

.res-name {
  flex: 1;
  font-size: 13px;
}

.fn-fail {
  width: 410px;
  overflow: hidden;
  background: linear-gradient(180deg, #fff, #fefafa);
}

.fn-fail .fn-head {
  margin: -16px -18px 14px;
  padding: 14px 18px;
  border-bottom: 1px solid #fecaca;
  background: linear-gradient(135deg, #fef2f2 0%, #fff 70%);
}

.fn-fail .ico {
  background: #ef4444;
}

.fn-fail.smart .fn-head {
  border-bottom-color: #bfdbfe;
  background: linear-gradient(135deg, #eff6ff 0%, #fff 70%);
}

.fn-fail.smart .ico {
  background: #3b82f6;
}

.count-badge {
  margin-left: auto;
  padding: 3px 10px;
  border: 1px solid #fecaca;
  border-radius: 100px;
  background: #fff;
  color: #991b1b;
  font-size: 11px;
  font-weight: 700;
}

.err-codes-box {
  padding: 10px 12px;
  border: 1px solid #fecaca;
  border-radius: 10px;
  background: #fef2f2;
}

.fallback-box {
  margin-top: 10px;
  padding: 10px 12px;
  border: 1px solid #fed7aa;
  border-radius: 10px;
  background: #fffaf3;
}

.fallback-label {
  margin-bottom: 8px;
  color: #b45309;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.fallback-row {
  display: flex;
  gap: 10px;
  align-items: center;
  padding: 8px 0;
}

.fallback-row + .fallback-row {
  border-top: 1px dashed #fde68a;
}

.fallback-logo {
  display: flex;
  width: 30px;
  height: 26px;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  background: #f59e0b;
  color: #fff;
  font-size: 9px;
  font-weight: 700;
}

.fallback-main {
  display: flex;
  min-width: 0;
  flex: 1;
  flex-direction: column;
}

.fallback-name {
  overflow: hidden;
  color: #1f2937;
  font-size: 12px;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fallback-code {
  overflow: hidden;
  color: #9ca3af;
  font-size: 11px;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.fallback-pct {
  flex-shrink: 0;
  padding: 3px 10px;
  border: 1px solid #fed7aa;
  border-radius: 100px;
  background: #fff;
  color: #c2410c;
  font-size: 11px;
  font-weight: 700;
}

.fallback-empty {
  margin-top: 10px;
  color: #9ca3af;
  font-size: 12px;
}

.err-codes-label {
  display: flex;
  gap: 6px;
  align-items: center;
  margin-bottom: 8px;
  color: #991b1b;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.fail-codes {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.code-pill {
  padding: 3px 9px;
  border: 1px solid #fecaca;
  border-radius: 100px;
  background: #fff;
  color: #991b1b;
  font-size: 11px;
}

.smart-info-box {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: stretch;
  padding: 10px 12px;
  border: 1px solid #bfdbfe;
  border-radius: 10px;
  background: linear-gradient(135deg, #eff6ff, #dbeafe);
}

.smart-title,
.smart-fallback-row {
  display: flex;
  gap: 10px;
  align-items: center;
}

.si-ico {
  flex-shrink: 0;
  font-size: 18px;
}

.si-text {
  color: #1e40af;
  font-size: 12px;
  font-weight: 500;
}

.smart-fallback-list {
  display: flex;
  flex-direction: column;
  gap: 0;
}

.smart-fallback-row {
  padding: 7px 0;
}

.smart-fallback-row + .smart-fallback-row {
  border-top: 1px dashed #bfdbfe;
}

.empty-line {
  color: #9ca3af;
  font-size: 12px;
}

.fn-end {
  width: 170px;
  background: linear-gradient(135deg, #fff, #f0fdf4);
}
</style>

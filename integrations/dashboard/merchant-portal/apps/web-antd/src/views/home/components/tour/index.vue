<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from 'vue';

import { CloseOutlined } from '@ant-design/icons-vue';
import { useScrollLock } from '@vueuse/core';

import { $t } from '#/locales';

import { useTour } from './use-tour';

const {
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
  next,
  prev,
  skip,
  finish,
  close,
} = useTour();

// tour 浮层期间锁住 body 滚动，避免底层页面随滚轮移动而聚光灯错位
const bodyLocked = useScrollLock(document.body);
watch(
  [visible, finishVisible],
  ([v, f]) => {
    bodyLocked.value = v || f;
  },
  { immediate: true },
);

// Home 卸载时无条件清理：覆盖「监听/定时器已注册但 tour 尚不可见」的窗口期，防泄漏
onBeforeUnmount(() => {
  close();
  bodyLocked.value = false;
});

const spotStyle = computed(() => ({
  left: `${spot.left}px`,
  top: `${spot.top}px`,
  width: `${spot.width}px`,
  height: `${spot.height}px`,
}));

const tipStyle = computed(() => ({
  left: `${tip.left}px`,
  top: `${tip.top}px`,
  visibility: (tip.ready ? 'visible' : 'hidden') as 'hidden' | 'visible',
}));
</script>

<template>
  <Teleport to="body">
    <!-- 引导浮层：聚光灯 + 气泡 -->
    <div v-if="visible" class="tour-overlay">
      <div class="tour-spotlight" :style="spotStyle"></div>
      <div
        class="tour-tip"
        data-tour-tip="1"
        :data-side="tip.side"
        :style="tipStyle"
      >
        <div class="welcome-strip">
          <span class="welcome-text">{{ welcomeText }}</span>
          <button
            class="tour-close"
            type="button"
            :title="$t('tour.skip')"
            @click="skip"
          >
            <CloseOutlined />
          </button>
        </div>
        <h4>{{ tipTitle }}</h4>
        <div class="body">
          <p>{{ tipBody }}</p>
        </div>
        <footer>
          <button v-if="!isFirst" class="ghost" type="button" @click="prev">
            {{ $t('tour.prev') }}
          </button>
          <span class="progress">
            <b>{{ progress.index }}</b> / {{ progress.total }}
          </span>
          <button class="primary" type="button" @click="next">
            {{ isLast ? $t('tour.done') : $t('tour.next') }}
          </button>
        </footer>
      </div>
    </div>

    <!-- 完成弹窗 -->
    <template v-if="finishVisible">
      <div class="tour-backdrop"></div>
      <div class="tour-welcome">
        <div class="tf-icon">🎉</div>
        <h3>{{ $t('tour.finishTitle') }}</h3>
        <p class="tf-sub">{{ $t('tour.finishSub') }}</p>
        <div class="tf-actions">
          <button type="button" @click="finish">
            {{ $t('tour.finishBtn') }}
          </button>
        </div>
      </div>
    </template>
  </Teleport>
</template>

<style scoped>
@keyframes tf-pop {
  from {
    opacity: 0;
    transform: translate(-50%, -46%) scale(0.94);
  }

  to {
    opacity: 1;
    transform: translate(-50%, -50%) scale(1);
  }
}

.tour-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;
  pointer-events: auto;
}

.tour-spotlight {
  position: absolute;
  pointer-events: none;
  border-radius: 10px;
  box-shadow: 0 0 0 9999px rgb(8 15 30 / 50%);
  transition: all 0.32s cubic-bezier(0.4, 0.2, 0.2, 1);
}

.tour-tip {
  position: absolute;
  width: 320px;
  max-width: calc(100vw - 32px);
  overflow: hidden;
  pointer-events: auto;
  background: #fff;
  border-radius: 10px;
  box-shadow:
    0 18px 48px rgb(20 32 51 / 18%),
    0 2px 6px rgb(20 32 51 / 10%);
  transition: all 0.32s cubic-bezier(0.4, 0.2, 0.2, 1);
}

/* × 做进欢迎条：白色图标、右对齐、与文字同行居中，无白色圆圈 */
.tour-close {
  display: flex;
  flex: none;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  font-size: 12px;
  color: #fff;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-radius: 5px;
  opacity: 0.85;
  transition: all 0.15s;
}

.tour-close:hover {
  background: rgb(255 255 255 / 22%);
  opacity: 1;
}

/* 关闭图标精确居中：消除 anticon 的 vertical-align 与 inline svg 的基线间隙 */
.tour-close :deep(.anticon) {
  display: flex;
  line-height: 0;
  vertical-align: 0;
}

.tour-close :deep(svg) {
  display: block;
}

.welcome-strip {
  display: flex;
  gap: 6px;
  align-items: center;
  justify-content: space-between;
  padding: 8px 10px 8px 16px;
  font-size: 13.5px;
  font-weight: 600;
  color: #fff;
  letter-spacing: 0.01em;
  background: linear-gradient(90deg, #f08363, #f5a07a);
}

.welcome-text {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.tour-tip h4 {
  padding: 14px 16px 6px;
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  line-height: 1.4;
  color: #1f2937;
}

.tour-tip .body {
  padding: 0 16px 8px;
  font-size: 13.5px;
  color: #4b5563;
}

.tour-tip .body p {
  margin: 0;
}

.tour-tip footer {
  position: relative;
  display: flex;
  gap: 8px;
  align-items: center;
  padding: 10px 14px 12px;
  background: #fbfcfe;
  border-top: 1px solid #f2f4f8;
}

/* 进度绝对居中，与「上一步」是否存在无关 */
.tour-tip .progress {
  position: absolute;
  left: 50%;
  flex: none;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #8a93a5;
  transform: translateX(-50%);
}

/* 「下一步」始终靠右（无「上一步」时也靠右） */
.tour-tip footer button.primary {
  margin-left: auto;
}

.tour-tip .progress b {
  font-weight: 700;
  color: #1f2937;
}

.tour-tip button {
  padding: 6px 12px;
  font: inherit;
  font-size: 13px;
  color: #1f2937;
  cursor: pointer;
  background: #fff;
  border: 1px solid #eceff4;
  border-radius: 6px;
}

.tour-tip button:hover {
  border-color: #c2cbdb;
}

.tour-tip button.primary {
  color: #fff;
  background: #ed6b2f;
  border-color: #ed6b2f;
}

.tour-tip button.primary:hover {
  background: #c2511a;
  border-color: #c2511a;
}

.tour-tip button.ghost {
  padding: 6px 8px;
  color: #8a93a5;
  border-color: transparent;
}

.tour-tip button.ghost:hover {
  color: #1f2937;
  background: #f2f4f8;
}

/* 气泡指示箭头 */
.tour-tip::before {
  position: absolute;
  display: none;
  width: 12px;
  height: 12px;
  content: '';
  background: #fff;
  transform: rotate(45deg);
}

.tour-tip[data-side='right']::before {
  top: 24px;
  left: -6px;
  display: block;
}

.tour-tip[data-side='left']::before {
  top: 24px;
  right: -6px;
  display: block;
}

.tour-tip[data-side='bottom']::before {
  top: -6px;
  left: 32px;
  display: block;
}

.tour-tip[data-side='top']::before {
  bottom: -6px;
  left: 32px;
  display: block;
}

/* 完成弹窗（移植原型 .tour-welcome） */
.tour-backdrop {
  position: fixed;
  inset: 0;
  z-index: 1000;
  background: rgb(8 15 30 / 50%);
}

.tour-welcome {
  position: fixed;
  top: 50%;
  left: 50%;
  z-index: 1001;
  width: 380px;
  max-width: calc(100vw - 32px);
  overflow: hidden;
  text-align: center;
  background: #fff;
  border-radius: 16px;
  box-shadow:
    0 18px 48px rgb(20 32 51 / 18%),
    0 2px 6px rgb(20 32 51 / 10%);
  transform: translate(-50%, -50%);
  animation: tf-pop 0.42s cubic-bezier(0.2, 1.2, 0.4, 1);
}

.tour-welcome .tf-icon {
  display: grid;
  place-items: center;
  width: 64px;
  height: 64px;
  margin: 32px auto 16px;
  font-size: 30px;
  line-height: 1;
  color: #fff;
  background: linear-gradient(135deg, #ed6b2f 0%, #f5a07a 100%);
  border-radius: 50%;
  box-shadow: 0 8px 20px rgb(237 107 47 / 32%);
}

.tour-welcome h3 {
  padding: 0 32px;
  margin: 0;
  font-size: 21px;
  font-weight: 700;
  color: #1f2937;
  letter-spacing: -0.01em;
}

.tour-welcome .tf-sub {
  padding: 0 32px;
  margin: 8px 0 24px;
  font-size: 13.5px;
  line-height: 1.55;
  color: #4b5563;
}

.tour-welcome .tf-actions {
  display: flex;
  justify-content: center;
  padding: 0 24px 24px;
}

.tour-welcome .tf-actions button {
  min-width: 140px;
  padding: 11px 32px;
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  color: #fff;
  cursor: pointer;
  background: #ed6b2f;
  border: 1px solid #ed6b2f;
  border-radius: 10px;
  transition:
    background 0.15s,
    transform 0.1s;
}

.tour-welcome .tf-actions button:hover {
  background: #c2511a;
  border-color: #c2511a;
}

.tour-welcome .tf-actions button:active {
  transform: scale(0.98);
}
</style>

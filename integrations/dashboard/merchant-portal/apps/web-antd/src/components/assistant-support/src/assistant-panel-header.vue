<script lang="ts" setup>
import {
  ArrowLeftOutlined,
  CloseOutlined,
  ReloadOutlined,
  RobotOutlined,
} from '@ant-design/icons-vue';
import { Button } from 'ant-design-vue';

withDefaults(
  defineProps<{
    backLabel?: string;
    closeLabel: string;
    loading: boolean;
    pageLabel: string;
    refreshLabel: string;
    showBack?: boolean;
    showRefresh?: boolean;
    title: string;
  }>(),
  {
    backLabel: '',
    showBack: false,
    showRefresh: true,
  },
);

defineEmits<{
  back: [];
  close: [];
  refresh: [];
}>();
</script>

<template>
  <header class="assistant-pro-head">
    <Button
      v-if="showBack"
      class="assistant-pro-head-btn assistant-pro-back"
      type="text"
      :aria-label="backLabel"
      :title="backLabel"
      @click="$emit('back')"
    >
      <ArrowLeftOutlined />
    </Button>
    <span class="assistant-pro-mark" aria-hidden="true">
      <RobotOutlined />
    </span>
    <span class="assistant-pro-title">
      <b>{{ title }}</b>
      <span><i aria-hidden="true"></i>{{ pageLabel }}</span>
    </span>
    <span class="assistant-pro-actions">
      <Button
        v-if="showRefresh"
        class="assistant-pro-head-btn"
        type="text"
        :disabled="loading"
        :aria-label="refreshLabel"
        :title="refreshLabel"
        @click="$emit('refresh')"
      >
        <ReloadOutlined />
      </Button>
      <Button
        class="assistant-pro-head-btn assistant-pro-close"
        type="text"
        :aria-label="closeLabel"
        :title="closeLabel"
        @click="$emit('close')"
      >
        <CloseOutlined />
      </Button>
    </span>
  </header>
</template>

<style scoped>
.assistant-pro-head {
  position: relative;
  display: flex;
  gap: 9px;
  align-items: center;
  min-height: 48px;
  padding: 9px 10px 8px 12px;
  color: var(--assistant-text, #171923);
  background: rgb(255 255 255 / 94%);
  border-bottom: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-pro-head::before {
  position: absolute;
  top: 0;
  right: 12px;
  left: 12px;
  height: 1px;
  content: '';
  background: linear-gradient(
    90deg,
    transparent,
    var(--assistant-accent, #ed6b2f),
    transparent
  );
  opacity: 0.72;
}

:global(.assistant-pro-panel.is-draggable) .assistant-pro-head {
  touch-action: none;
  cursor: grab;
  user-select: none;
}

:global(.assistant-pro-panel.is-dragging) .assistant-pro-head {
  cursor: grabbing;
}

.assistant-pro-mark {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 26px;
  height: 26px;
  font-size: 14px;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 7px;
  box-shadow:
    inset 0 0 0 1px rgb(255 255 255 / 70%),
    0 5px 14px rgb(237 107 47 / 11%);
}

.assistant-pro-title {
  flex: 1;
  min-width: 0;
  touch-action: inherit;
  cursor: inherit;
  user-select: inherit;
}

.assistant-pro-title b {
  display: block;
  font-size: 13px;
  font-weight: 620;
  line-height: 18px;
}

.assistant-pro-title span {
  display: inline-flex;
  gap: 5px;
  align-items: center;
  overflow: hidden;
  font-size: 12px;
  line-height: 16px;
  color: var(--assistant-muted, #9199aa);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-pro-title i {
  display: inline-block;
  flex: 0 0 auto;
  width: 5px;
  height: 5px;
  background: #55d58a;
  border-radius: 999px;
  box-shadow: 0 0 0 3px rgb(85 213 138 / 11%);
}

.assistant-pro-actions {
  display: flex;
  gap: 2px;
  align-items: center;
}

.assistant-pro-head-btn {
  display: inline-flex;
  justify-content: center;
  width: 28px;
  min-width: 28px;
  height: 28px;
  padding: 0;
  color: var(--assistant-muted, #9199aa);
  border-radius: 7px;
}

.assistant-pro-head-btn:hover,
.assistant-pro-head-btn:focus-visible {
  color: var(--assistant-accent-hover, #c2511a);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
}
</style>

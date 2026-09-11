<script lang="ts" setup>
import type { AssistantContextCard } from '#/api/assistant-support';

import { RightOutlined, ThunderboltOutlined } from '@ant-design/icons-vue';
import { Spin } from 'ant-design-vue';

defineProps<{
  cards: AssistantContextCard[];
  countLabel: string;
  label: string;
  loading: boolean;
}>();

defineEmits<{
  submit: [question: string];
}>();
</script>

<template>
  <section
    v-if="cards.length > 0 || loading"
    class="assistant-pro-suggestions"
    :aria-label="label"
  >
    <div class="assistant-pro-suggestion-head">
      <span>
        <ThunderboltOutlined />
        {{ label }}
      </span>
      <small>{{ countLabel }}</small>
      <Spin v-if="loading" size="small" />
    </div>
    <div v-if="cards.length > 0" class="assistant-pro-chip-row">
      <button
        v-for="card in cards"
        :key="card.id"
        class="assistant-pro-suggestion-card"
        type="button"
        @click="$emit('submit', card.action?.question || card.question)"
      >
        <span>{{ card.action?.label || card.label }}</span>
        <RightOutlined aria-hidden="true" />
      </button>
    </div>
  </section>
</template>

<style scoped>
.assistant-pro-suggestions {
  padding: 9px 12px 10px;
  background: var(--assistant-surface, #fff);
  border-bottom: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-pro-suggestion-head {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 7px;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 18px;
  color: var(--assistant-text-soft, #424857);
}

.assistant-pro-suggestion-head span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}

.assistant-pro-suggestion-head span svg {
  color: var(--assistant-accent, #ed6b2f);
}

.assistant-pro-suggestion-head small {
  margin-left: auto;
  font-size: 11px;
  font-weight: 500;
  color: var(--assistant-muted, #9199aa);
}

.assistant-pro-chip-row {
  display: flex;
  gap: 7px;
  padding-bottom: 1px;
  overflow-x: auto;
  scrollbar-width: none;
}

.assistant-pro-chip-row::-webkit-scrollbar {
  display: none;
}

.assistant-pro-suggestion-card {
  display: grid;
  flex: 0 0 auto;
  grid-template-columns: minmax(0, 1fr) 12px;
  gap: 8px;
  align-items: center;
  min-width: 138px;
  max-width: 228px;
  min-height: 34px;
  padding: 7px 9px;
  overflow: hidden;
  font: inherit;
  font-size: 12px;
  font-weight: 520;
  line-height: 18px;
  color: var(--assistant-text-soft, #424857);
  text-align: left;
  cursor: pointer;
  background: var(--assistant-surface-raised, #fff);
  border: 1px solid var(--assistant-border, #e6e8ef);
  border-radius: 7px;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    color 0.16s ease,
    transform 0.16s ease;
  animation: assistant-suggestion-in 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-pro-suggestion-card:last-child {
  margin-right: 1px;
}

.assistant-pro-suggestion-card span {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-pro-suggestion-card svg {
  align-self: center;
  font-size: 10px;
  color: #9aa1af;
}

.assistant-pro-suggestion-card:hover,
.assistant-pro-suggestion-card:focus-visible {
  color: var(--assistant-accent-hover, #c2511a);
  background: var(--assistant-surface-hover, #f4f5f9);
  border-color: var(--assistant-border-strong, rgb(237 107 47 / 28%));
  outline: none;
  box-shadow: 0 8px 20px rgb(0 0 0 / 18%);
  transform: translateY(-1px);
}

.assistant-pro-suggestion-card:nth-child(2) {
  animation-delay: 0.04s;
}

.assistant-pro-suggestion-card:nth-child(3) {
  animation-delay: 0.08s;
}

.assistant-pro-suggestion-card:nth-child(4) {
  animation-delay: 0.12s;
}

@keyframes assistant-suggestion-in {
  from {
    opacity: 0;
    transform: translateY(7px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-pro-suggestion-card {
    transition: none;
    animation: none;
  }
}
</style>

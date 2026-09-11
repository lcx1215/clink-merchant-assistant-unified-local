<script lang="ts" setup>
import type { AssistantConversationSummary } from '#/api/assistant-support';

import { computed } from 'vue';

import {
  MessageOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import { Spin } from 'ant-design-vue';

const props = defineProps<{
  conversations: AssistantConversationSummary[];
  emptyHint: string;
  emptyLabel: string;
  errorText: string;
  hasMore: boolean;
  loading: boolean;
  loadingMore: boolean;
  locale: string;
  loadMoreLabel: string;
  newConversationLabel: string;
  retryLabel: string;
  title: string;
}>();

defineEmits<{
  newConversation: [];
  loadMore: [];
  retry: [];
  select: [id: string];
}>();

const dateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(props.locale, {
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      month: 'short',
    }),
);

function formattedTime(value?: string) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp)
    ? dateFormatter.value.format(timestamp)
    : '';
}
</script>

<template>
  <section class="assistant-conversations">
    <div class="assistant-conversations-heading">
      <div>
        <h2>{{ title }}</h2>
        <p v-if="conversations.length > 0">{{ conversations.length }}</p>
      </div>
      <button type="button" @click="$emit('newConversation')">
        {{ newConversationLabel }}
      </button>
    </div>

    <div v-if="loading" class="assistant-conversations-state" role="status">
      <Spin />
    </div>

    <div
      v-else-if="errorText"
      class="assistant-conversations-state assistant-conversations-error"
      role="alert"
    >
      <span aria-hidden="true"><ReloadOutlined /></span>
      <strong>{{ errorText }}</strong>
      <button type="button" @click="$emit('retry')">{{ retryLabel }}</button>
    </div>

    <div
      v-else-if="conversations.length > 0"
      class="assistant-conversation-list"
    >
      <button
        v-for="conversation in conversations"
        :key="conversation.conversation_id"
        class="assistant-conversation-row"
        type="button"
        @click="$emit('select', conversation.conversation_id)"
      >
        <span class="assistant-conversation-icon" aria-hidden="true">
          <MessageOutlined />
        </span>
        <span class="assistant-conversation-copy">
          <strong>{{
            conversation.title || conversation.question || emptyLabel
          }}</strong>
          <span>{{
            conversation.summary || conversation.answer_preview || emptyHint
          }}</span>
        </span>
        <span class="assistant-conversation-meta">
          <time
            v-if="
              formattedTime(conversation.updated_at || conversation.received_at)
            "
          >
            {{
              formattedTime(conversation.updated_at || conversation.received_at)
            }}
          </time>
          <RightOutlined aria-hidden="true" />
        </span>
      </button>
      <button
        v-if="hasMore"
        class="assistant-conversations-load-more"
        :aria-busy="loadingMore"
        :disabled="loadingMore"
        type="button"
        @click="$emit('loadMore')"
      >
        <Spin v-if="loadingMore" size="small" />
        {{ loadMoreLabel }}
      </button>
    </div>

    <div v-else class="assistant-conversations-state">
      <span aria-hidden="true"><MessageOutlined /></span>
      <strong>{{ emptyLabel }}</strong>
      <p>{{ emptyHint }}</p>
    </div>
  </section>
</template>

<style scoped>
.assistant-conversations {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  color: var(--assistant-text-soft, #424857);
  scrollbar-color: #cdd1dc transparent;
  scrollbar-width: thin;
  background: var(--assistant-bg, #f7f8fb);
  animation: assistant-conversations-in 0.34s cubic-bezier(0.22, 1, 0.36, 1)
    both;
}

.assistant-conversations-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 16px;
  background: var(--assistant-surface, #fff);
  border-bottom: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-conversations-heading > div {
  display: flex;
  gap: 8px;
  align-items: baseline;
}

.assistant-conversations-heading h2 {
  margin: 0;
  font-size: 18px;
  font-weight: 640;
  line-height: 24px;
  color: var(--assistant-text, #171923);
}

.assistant-conversations-heading p {
  margin: 0;
  font-size: 12px;
  color: var(--assistant-muted, #9199aa);
}

.assistant-conversations button {
  font: inherit;
}

.assistant-conversations-heading button,
.assistant-conversations-state button {
  min-height: 32px;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 650;
  color: var(--assistant-accent-hover, #c2511a);
  cursor: pointer;
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 7px;
}

.assistant-conversations-heading button:hover,
.assistant-conversations-heading button:focus-visible,
.assistant-conversations-state button:hover,
.assistant-conversations-state button:focus-visible {
  color: #9f4318;
  background: rgb(237 107 47 / 15%);
  border-color: var(--assistant-accent-hover, #c2511a);
  outline: none;
}

.assistant-conversation-list {
  padding: 4px 0;
}

.assistant-conversation-row {
  display: grid;
  grid-template-columns: 32px minmax(0, 1fr) auto;
  gap: 10px;
  align-items: center;
  width: 100%;
  min-height: 64px;
  padding: 9px 14px;
  color: inherit;
  text-align: left;
  cursor: pointer;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--assistant-border, #e6e8ef);
  animation: assistant-conversation-in 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-conversation-row:hover,
.assistant-conversation-row:focus-visible {
  background: var(--assistant-surface-hover, #f4f5f9);
  outline: none;
}

.assistant-conversations-load-more {
  display: flex;
  gap: 8px;
  align-items: center;
  justify-content: center;
  width: calc(100% - 28px);
  min-height: 32px;
  margin: 10px 14px;
  padding: 6px 10px;
  font-size: 12px;
  font-weight: 650;
  color: var(--assistant-accent-hover, #c2511a);
  cursor: pointer;
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 7px;
}

.assistant-conversations-load-more:hover,
.assistant-conversations-load-more:focus-visible {
  color: #9f4318;
  background: rgb(237 107 47 / 15%);
  border-color: var(--assistant-accent-hover, #c2511a);
  outline: none;
}

.assistant-conversations-load-more:disabled {
  cursor: wait;
  opacity: 0.7;
}

.assistant-conversation-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 8px;
}

.assistant-conversation-copy {
  min-width: 0;
}

.assistant-conversation-copy strong,
.assistant-conversation-copy span {
  display: block;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-conversation-copy strong {
  font-size: 13px;
  font-weight: 600;
  line-height: 18px;
  color: var(--assistant-text, #171923);
}

.assistant-conversation-copy span {
  margin-top: 2px;
  font-size: 11.5px;
  line-height: 17px;
  color: var(--assistant-text-soft, #424857);
}

.assistant-conversation-meta {
  display: flex;
  flex-direction: column;
  gap: 8px;
  align-items: flex-end;
  font-size: 10px;
  color: var(--assistant-muted, #9199aa);
}

.assistant-conversations-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  color: var(--assistant-muted, #9199aa);
  text-align: center;
}

.assistant-conversations-state > span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  font-size: 18px;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 10px;
}

.assistant-conversations-state strong {
  margin-top: 12px;
  font-size: 14px;
  color: var(--assistant-text, #171923);
}

.assistant-conversation-row:nth-child(2) {
  animation-delay: 0.035s;
}

.assistant-conversation-row:nth-child(3) {
  animation-delay: 0.07s;
}

.assistant-conversation-row:nth-child(4) {
  animation-delay: 0.105s;
}

@keyframes assistant-conversation-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@keyframes assistant-conversations-in {
  from {
    opacity: 0;
    transform: translateY(10px) scale(0.99);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-conversations,
  .assistant-conversation-row {
    animation: none;
  }
}

.assistant-conversations-state p {
  max-width: 240px;
  margin: 5px 0 14px;
  font-size: 12px;
  line-height: 18px;
}

.assistant-conversations-error > span {
  color: #c2410c;
  background: #fff7ed;
  border-color: #fed7aa;
}
</style>

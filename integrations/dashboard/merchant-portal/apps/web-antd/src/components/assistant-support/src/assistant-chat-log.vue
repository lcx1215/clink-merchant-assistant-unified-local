<script lang="ts" setup>
import type { AssistantChatMessage } from './types';

import type { AssistantSourceCard } from '#/api/assistant-support';

import { RobotOutlined } from '@ant-design/icons-vue';

defineProps<{
  messages: AssistantChatMessage[];
  pendingAssistantMessageId: string;
  sourceFallback: string;
  sourcesLabel: string;
  youInitial: string;
}>();

const SOURCE_FOOTER_LABEL_PATTERN =
  /(?:^|\n)\s*(?:资料来源|参考资料|来源|Sources?|References?)\s*[:：][\s\S]*$/i;
const URL_PATTERN = /https?:\/\/\S+/i;

function sourceCardLabel(source: AssistantSourceCard, fallback: string) {
  const label = source.label || fallback;
  return `${label}: ${source.title}`;
}

function displayContent(message: AssistantChatMessage) {
  if (!message.sources?.length) return message.content;
  const match = SOURCE_FOOTER_LABEL_PATTERN.exec(message.content);
  if (!match || !URL_PATTERN.test(match[0])) return message.content;
  return message.content.slice(0, match.index).trimEnd();
}
</script>

<template>
  <div
    class="assistant-pro-chat-log"
    role="log"
    aria-live="polite"
    aria-relevant="additions"
  >
    <div
      v-for="message in messages"
      :key="message.id"
      class="assistant-pro-message"
      :class="`assistant-pro-message-${message.role}`"
    >
      <span class="assistant-pro-avatar" aria-hidden="true">
        <RobotOutlined v-if="message.role === 'assistant'" />
        <span v-else>{{ youInitial }}</span>
      </span>
      <div class="assistant-pro-bubble">
        <div
          v-if="message.id === pendingAssistantMessageId"
          class="assistant-support-typing"
        >
          <span></span>
          <span></span>
          <span></span>
        </div>
        <p v-else>{{ displayContent(message) }}</p>
        <div
          v-if="message.sources && message.sources.length > 0"
          class="assistant-pro-sources"
        >
          <span class="assistant-pro-source-label">{{ sourcesLabel }}</span>
          <span
            v-for="source in message.sources"
            :key="`${message.id}-${source.id}`"
            class="assistant-pro-source-entry"
          >
            <a
              v-if="source.url"
              :href="source.url"
              :title="sourceCardLabel(source, sourceFallback)"
              target="_blank"
              rel="noreferrer"
            >
              {{ source.title }}
            </a>
            <span
              v-else
              class="assistant-pro-source-disabled"
              :title="sourceCardLabel(source, sourceFallback)"
            >
              {{ source.title }}
            </span>
          </span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.assistant-pro-chat-log {
  flex: 1;
  min-height: 0;
  padding: 14px 12px 12px;
  overflow: auto;
  color: var(--assistant-text-soft, #424857);
  scrollbar-color: #cdd1dc transparent;
  scrollbar-width: thin;
  user-select: text;
  background: linear-gradient(180deg, #f5f6fa, var(--assistant-bg, #f7f8fb));
}

.assistant-pro-message {
  display: flex;
  gap: 7px;
  align-items: flex-start;
  min-width: 0;
  margin-bottom: 10px;
  animation: assistant-message-in 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-pro-message-user {
  justify-content: flex-end;
}

.assistant-pro-message-user .assistant-pro-avatar {
  display: none;
  order: 2;
}

.assistant-pro-avatar {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  font-size: 12px;
  font-weight: 600;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 7px;
}

.assistant-pro-bubble {
  min-width: 0;
  max-width: min(338px, 100%);
  padding: 9px 11px;
  font-size: 13px;
  font-weight: 430;
  line-height: 1.58;
  color: var(--assistant-text-soft, #424857);
  word-break: break-word;
  overflow-wrap: anywhere;
  cursor: text;
  background: var(--assistant-surface-raised, #fff);
  border: 1px solid var(--assistant-border, #e6e8ef);
  border-radius: 8px;
  box-shadow: 0 8px 22px rgb(0 0 0 / 12%);
}

.assistant-pro-message-user .assistant-pro-bubble {
  padding: 7px 9px;
  color: #252936;
  background: #eef0f5;
  border: 1px solid #dde1e9;
  box-shadow: 0 5px 14px rgb(22 27 45 / 6%);
}

.assistant-pro-bubble p {
  max-width: 100%;
  margin: 0;
  word-break: break-word;
  overflow-wrap: anywhere;
  white-space: pre-wrap;
}

.assistant-pro-sources {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  padding-top: 0;
  margin-top: 7px;
}

.assistant-pro-source-label,
.assistant-pro-source-entry > a,
.assistant-pro-source-entry > .assistant-pro-source-disabled {
  display: inline-flex;
  align-items: center;
  min-height: 22px;
  font-size: 11px;
  border-radius: 999px;
}

.assistant-pro-source-label {
  font-weight: 600;
  color: var(--assistant-muted, #9199aa);
}

.assistant-pro-source-entry {
  display: contents;
}

.assistant-pro-source-entry > a,
.assistant-pro-source-entry > .assistant-pro-source-disabled {
  max-width: min(230px, 100%);
  padding: 2px 7px;
  overflow: hidden;
  color: var(--assistant-accent-hover, #c2511a);
  text-decoration: none;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid rgb(237 107 47 / 14%);
}

.assistant-pro-source-entry > a:hover {
  color: #9f4318;
  background: rgb(237 107 47 / 15%);
}

.assistant-support-typing {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  height: 20px;
}

.assistant-support-typing span {
  display: inline-block;
  width: 5px;
  height: 5px;
  background: var(--assistant-accent, #ed6b2f);
  border-radius: 999px;
  animation: assistant-typing 1s ease-in-out infinite;
}

.assistant-support-typing span:nth-child(2) {
  animation-delay: 0.12s;
}

.assistant-support-typing span:nth-child(3) {
  animation-delay: 0.24s;
}

@keyframes assistant-typing {
  0%,
  100% {
    opacity: 0.35;
    transform: translateY(0);
  }

  50% {
    opacity: 1;
    transform: translateY(-2px);
  }
}

.assistant-pro-message:nth-child(2) {
  animation-delay: 0.035s;
}

.assistant-pro-message:nth-child(3) {
  animation-delay: 0.07s;
}

.assistant-pro-message:nth-child(4) {
  animation-delay: 0.105s;
}

@keyframes assistant-message-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.992);
  }

  to {
    opacity: 1;
    transform: translateY(0) scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-pro-message,
  .assistant-support-typing span {
    animation: none;
  }
}
</style>

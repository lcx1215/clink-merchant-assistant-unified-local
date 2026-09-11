<script lang="ts" setup>
import type { AssistantUpdateSummary } from '#/api/assistant-support';

import { computed } from 'vue';

import {
  CalendarOutlined,
  NotificationOutlined,
  ReloadOutlined,
  RightOutlined,
} from '@ant-design/icons-vue';
import { Spin } from 'ant-design-vue';

const props = defineProps<{
  dateFallback: string;
  emptyHint: string;
  emptyLabel: string;
  errorText: string;
  loading: boolean;
  locale: string;
  readMoreLabel: string;
  retryLabel: string;
  subtitle: string;
  title: string;
  updates: AssistantUpdateSummary[];
}>();

defineEmits<{
  retry: [];
}>();

const dateFormatter = computed(
  () =>
    new Intl.DateTimeFormat(props.locale, {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),
);

function formattedDate(value?: string) {
  const timestamp = Date.parse(String(value || ''));
  return Number.isFinite(timestamp)
    ? dateFormatter.value.format(timestamp)
    : props.dateFallback;
}

function safeWebUrl(value?: string) {
  const candidate = String(value || '').trim();
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate, window.location.origin);
    if (parsed.origin === window.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
    return parsed.protocol === 'https:' ? parsed.href : '';
  } catch {
    return '';
  }
}
</script>

<template>
  <section class="assistant-updates" :aria-busy="loading">
    <header class="assistant-updates-heading">
      <div>
        <span>{{ subtitle }}</span>
        <h2>{{ title }}</h2>
      </div>
      <p v-if="updates.length > 0">{{ updates.length }}</p>
    </header>

    <div v-if="loading" class="assistant-updates-state" role="status">
      <Spin />
    </div>

    <div
      v-else-if="errorText"
      class="assistant-updates-state assistant-updates-error"
      role="alert"
    >
      <span aria-hidden="true"><ReloadOutlined /></span>
      <strong>{{ errorText }}</strong>
      <button type="button" @click="$emit('retry')">{{ retryLabel }}</button>
    </div>

    <ul v-else-if="updates.length > 0" class="assistant-update-list">
      <li v-for="update in updates" :key="update.id">
        <article class="assistant-update-card">
          <div class="assistant-update-media">
            <img
              v-if="safeWebUrl(update.image_url)"
              :alt="update.title"
              :src="safeWebUrl(update.image_url)"
            />
            <NotificationOutlined v-else aria-hidden="true" />
          </div>

          <div class="assistant-update-copy">
            <div class="assistant-update-meta">
              <span v-if="update.category">{{ update.category }}</span>
              <time>
                <CalendarOutlined aria-hidden="true" />
                {{ formattedDate(update.published_at) }}
              </time>
            </div>
            <h3>{{ update.title }}</h3>
            <p v-if="update.summary">{{ update.summary }}</p>
            <a
              v-if="safeWebUrl(update.url)"
              :href="safeWebUrl(update.url)"
              rel="noopener noreferrer"
              target="_blank"
            >
              {{ readMoreLabel }}
              <RightOutlined aria-hidden="true" />
            </a>
          </div>
        </article>
      </li>
    </ul>

    <div v-else class="assistant-updates-state">
      <span aria-hidden="true"><NotificationOutlined /></span>
      <strong>{{ emptyLabel }}</strong>
      <p>{{ emptyHint }}</p>
    </div>
  </section>
</template>

<style scoped>
.assistant-updates {
  display: flex;
  flex: 1;
  flex-direction: column;
  min-height: 0;
  overflow: auto;
  color: var(--assistant-text-soft, #424857);
  scrollbar-color: #cdd1dc transparent;
  scrollbar-width: thin;
  background: var(--assistant-bg, #f7f8fb);
  animation: assistant-updates-in 0.34s cubic-bezier(0.22, 1, 0.36, 1) both;
}

.assistant-updates-heading {
  display: flex;
  flex: 0 0 auto;
  align-items: flex-end;
  justify-content: space-between;
  padding: 16px;
  background: var(--assistant-surface, #fff);
  border-bottom: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-updates-heading span {
  display: block;
  font-size: 11px;
  font-weight: 650;
  line-height: 16px;
  color: var(--assistant-accent, #ed6b2f);
}

.assistant-updates-heading h2 {
  margin: 2px 0 0;
  font-size: 18px;
  font-weight: 640;
  line-height: 24px;
  color: var(--assistant-text, #171923);
}

.assistant-updates-heading p {
  margin: 0 0 2px;
  font-size: 12px;
  color: var(--assistant-muted, #9199aa);
}

.assistant-update-list {
  padding: 10px;
  margin: 0;
  list-style: none;
}

.assistant-update-list li + li {
  margin-top: 8px;
}

.assistant-update-card {
  display: grid;
  grid-template-columns: 96px minmax(0, 1fr);
  min-height: 118px;
  overflow: hidden;
  background: var(--assistant-surface, #fff);
  border: 1px solid var(--assistant-border, #e6e8ef);
  border-radius: 8px;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.assistant-update-card:hover {
  border-color: var(--assistant-border-strong, rgb(237 107 47 / 28%));
  box-shadow: 0 8px 20px rgb(22 27 45 / 8%);
  transform: translateY(-1px);
}

.assistant-update-media {
  display: flex;
  align-items: center;
  justify-content: center;
  min-width: 0;
  overflow: hidden;
  font-size: 24px;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border-right: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-update-media img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.assistant-update-copy {
  min-width: 0;
  padding: 10px 11px;
}

.assistant-update-meta {
  display: flex;
  gap: 8px;
  align-items: center;
  min-width: 0;
  font-size: 10.5px;
  line-height: 16px;
  color: var(--assistant-muted, #9199aa);
}

.assistant-update-meta > span {
  max-width: 92px;
  overflow: hidden;
  font-weight: 650;
  color: var(--assistant-accent-hover, #c2511a);
  text-overflow: ellipsis;
  white-space: nowrap;
}

.assistant-update-meta time {
  display: inline-flex;
  gap: 4px;
  align-items: center;
}

.assistant-update-copy h3 {
  display: -webkit-box;
  margin: 5px 0 0;
  overflow: hidden;
  font-size: 13px;
  font-weight: 650;
  line-height: 18px;
  color: var(--assistant-text, #171923);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.assistant-update-copy p {
  display: -webkit-box;
  margin: 4px 0 0;
  overflow: hidden;
  font-size: 11.5px;
  line-height: 17px;
  color: var(--assistant-text-soft, #424857);
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
}

.assistant-update-copy a {
  display: inline-flex;
  gap: 4px;
  align-items: center;
  margin-top: 7px;
  font-size: 11px;
  font-weight: 650;
  color: var(--assistant-accent-hover, #c2511a);
  text-decoration: none;
}

.assistant-update-copy a:hover,
.assistant-update-copy a:focus-visible {
  color: #9f4318;
  text-decoration: underline;
  outline: none;
}

.assistant-updates-state {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 32px;
  color: var(--assistant-muted, #9199aa);
  text-align: center;
}

.assistant-updates-state > span {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 42px;
  height: 42px;
  font-size: 18px;
  color: var(--assistant-accent, #ed6b2f);
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 8px;
}

.assistant-updates-state strong {
  margin-top: 12px;
  font-size: 14px;
  color: var(--assistant-text, #171923);
}

.assistant-updates-state p {
  max-width: 250px;
  margin: 5px 0 0;
  font-size: 12px;
  line-height: 18px;
}

.assistant-updates-state button {
  min-height: 32px;
  padding: 6px 10px;
  margin-top: 12px;
  font: inherit;
  font-size: 12px;
  font-weight: 650;
  color: var(--assistant-accent-hover, #c2511a);
  cursor: pointer;
  background: var(--assistant-accent-soft, rgb(237 107 47 / 9%));
  border: 1px solid var(--assistant-border-strong, rgb(237 107 47 / 28%));
  border-radius: 7px;
}

.assistant-updates-state button:hover,
.assistant-updates-state button:focus-visible {
  color: #9f4318;
  background: rgb(237 107 47 / 15%);
  border-color: var(--assistant-accent-hover, #c2511a);
  outline: none;
}

.assistant-updates-error > span {
  color: #b45309;
  background: #fff7ed;
  border-color: #fed7aa;
}

@keyframes assistant-updates-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 420px) {
  .assistant-update-card {
    grid-template-columns: 82px minmax(0, 1fr);
  }
}

@media (prefers-reduced-motion: reduce) {
  .assistant-updates,
  .assistant-update-card {
    animation: none;
    transition: none;
  }
}
</style>

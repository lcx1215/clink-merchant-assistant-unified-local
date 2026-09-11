<script lang="ts" setup>
import { ref } from 'vue';

import { SendOutlined } from '@ant-design/icons-vue';
import { Button, Textarea } from 'ant-design-vue';

const props = defineProps<{
  inputAria: string;
  placeholder: string;
  sendAria: string;
  value: string;
}>();

const emit = defineEmits<{
  keydown: [event: KeyboardEvent];
  submit: [];
  updateValue: [value: string];
}>();

const textareaRef = ref<null | { focus?: () => void }>(null);

function focus() {
  textareaRef.value?.focus?.();
}

defineExpose({ focus });
</script>

<template>
  <form class="assistant-pro-composer" @submit.prevent="emit('submit')">
    <div class="assistant-pro-composer-inner">
      <Textarea
        ref="textareaRef"
        :value="props.value"
        :aria-label="inputAria"
        :auto-size="{ minRows: 1, maxRows: 3 }"
        :placeholder="placeholder"
        @keydown="emit('keydown', $event)"
        @update:value="emit('updateValue', $event)"
      />
      <Button
        :aria-label="sendAria"
        class="assistant-pro-send"
        html-type="submit"
        :disabled="!value.trim()"
        type="primary"
      >
        <SendOutlined />
      </Button>
    </div>
  </form>
</template>

<style scoped>
.assistant-pro-composer {
  padding: 10px;
  background: rgb(255 255 255 / 98%);
  border-top: 1px solid var(--assistant-border, #e6e8ef);
}

.assistant-pro-composer-inner {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 34px;
  gap: 6px;
  align-items: flex-end;
  padding: 4px;
  background: var(--assistant-surface-raised, #fff);
  border: 1px solid #dfe2ea;
  border-radius: 8px;
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / 80%),
    0 6px 18px rgb(22 27 45 / 6%);
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease;
}

.assistant-pro-composer-inner:focus-within {
  border-color: var(--assistant-accent, #ed6b2f);
  box-shadow:
    0 0 0 3px rgb(237 107 47 / 14%),
    inset 0 1px 0 rgb(255 255 255 / 80%);
}

.assistant-pro-composer :deep(.ant-input) {
  min-height: 32px !important;
  padding: 6px 7px;
  font-size: 13px;
  color: var(--assistant-text, #171923);
  caret-color: var(--assistant-accent-hover, #c2511a);
  background: transparent;
  border: 0;
  border-radius: 6px;
  box-shadow: none;
}

.assistant-pro-composer :deep(.ant-input:focus),
.assistant-pro-composer :deep(.ant-input-focused) {
  box-shadow: none;
}

.assistant-pro-composer :deep(.ant-input::placeholder) {
  color: #9299a8;
}

.assistant-pro-send {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  min-width: 32px;
  height: 32px;
  background: var(--assistant-accent, #ed6b2f);
  border-color: var(--assistant-accent, #ed6b2f);
  border-radius: 7px;
  box-shadow: 0 6px 16px rgb(237 107 47 / 24%);
}

.assistant-pro-send:hover,
.assistant-pro-send:focus-visible {
  background: var(--assistant-accent-hover, #c2511a);
  border-color: var(--assistant-accent-hover, #c2511a);
}
</style>

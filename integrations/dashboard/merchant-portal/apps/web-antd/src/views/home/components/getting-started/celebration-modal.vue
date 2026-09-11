<script setup lang="ts">
import { Modal } from 'ant-design-vue';

import { $t } from '#/locales';

defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
</script>

<template>
  <Modal
    :open="open"
    :footer="null"
    :closable="false"
    :mask-closable="false"
    centered
    width="420px"
    @cancel="emit('close')"
  >
    <div class="flex flex-col items-center px-4 py-6 text-center">
      <div
        class="mb-4 flex size-16 items-center justify-center rounded-full bg-green-100 text-3xl"
      >
        🎉
      </div>
      <h3 class="text-foreground mb-1.5 text-lg font-bold">
        {{ $t('getting-started.celebration.title') }}
      </h3>
      <p class="text-muted-foreground mb-1 text-sm">
        {{ $t('getting-started.celebration.subtitle') }}
      </p>
      <!-- 与副标题同字号样式：提示用户点击面板「完成」按钮退出上线指引 -->
      <p class="text-muted-foreground mb-6 text-sm">
        {{ $t('getting-started.celebration.completeHint') }}
      </p>
      <button
        type="button"
        class="bg-primary hover:bg-primary/90 w-full rounded-md py-2.5 text-sm font-semibold text-white transition"
        @click="emit('close')"
      >
        {{ $t('getting-started.celebration.action') }}
      </button>
    </div>
  </Modal>
</template>

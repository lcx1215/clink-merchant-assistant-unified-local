<script setup lang="ts">
import { ref } from 'vue';

import { message } from 'ant-design-vue';

import { $t } from '#/locales';

/**
 * 第 3 步内嵌的 AI Prompt 卡：让用户把接入 Prompt 复制给 AI Agent。
 * 终端区只展示一句中文 teaser（带高亮的两个外链），真正复制的是完整多行 Prompt。
 */

/** Prompt 中使用的两个外链；预览区隐藏协议头以保持简洁。 */
const REPO_URL = 'https://github.com/clinkbillcom/clink-integ-skills';
const DOC_URL = 'https://docs.clinkbill.com/api-reference/introduction';
const REPO_DISPLAY_URL = REPO_URL.replace(/^https?:\/\//, '');
const DOC_DISPLAY_URL = DOC_URL.replace(/^https?:\/\//, '');

/** 复制成功的短暂态：按钮文案 / 配色切换 */
const copied = ref(false);

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(
      $t('getting-started.aiPrompt.prompt', {
        docUrl: DOC_URL,
        repoUrl: REPO_URL,
      }),
    );
    copied.value = true;
    message.success($t('getting-started.aiPrompt.copySuccess'));
    setTimeout(() => {
      copied.value = false;
    }, 2400);
  } catch {
    message.error($t('getting-started.aiPrompt.copyFailed'));
  }
}
</script>

<template>
  <div
    class="overflow-hidden rounded-lg border border-orange-200 bg-gradient-to-br from-orange-50 via-orange-50/40 to-white p-3.5"
  >
    <!-- eyebrow 标签 -->
    <span
      class="bg-primary/10 text-primary inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
    >
      {{ $t('getting-started.aiPrompt.eyebrow') }}
    </span>
    <div class="text-foreground mt-2 text-sm font-bold">
      {{ $t('getting-started.aiPrompt.title') }}
    </div>
    <div class="text-muted-foreground mt-1 text-xs leading-relaxed">
      {{ $t('getting-started.aiPrompt.desc') }}
    </div>

    <!-- 终端风格 teaser 块 -->
    <div
      class="mt-3 overflow-hidden rounded-md border border-[#1f2937] bg-[#0d1117]"
    >
      <div
        class="flex items-center gap-1.5 border-b border-[#21262d] bg-[#161b22] px-2.5 py-1.5"
      >
        <span class="size-[7px] rounded-full bg-[#ff5f57]"></span>
        <span class="size-[7px] rounded-full bg-[#febc2e]"></span>
        <span class="size-[7px] rounded-full bg-[#28c840]"></span>
        <span class="ml-1.5 font-mono text-[10px] text-[#8b949e]">
          {{ $t('getting-started.aiPrompt.terminalLabel') }}
        </span>
      </div>
      <div
        class="break-words px-3 py-2.5 font-mono text-[11px] leading-relaxed text-[#d1d5db]"
      >
        <span class="mr-1 font-bold text-[#ff8a3d]">$</span>
        {{ $t('getting-started.aiPrompt.teaserPrefix') }}
        <span class="text-[#79c0ff]">{{ REPO_DISPLAY_URL }}</span>
        {{ $t('getting-started.aiPrompt.teaserMid') }}
        <span class="text-[#79c0ff]">{{ DOC_DISPLAY_URL }}</span>
        {{ $t('getting-started.aiPrompt.teaserSuffix') }}
      </div>
    </div>

    <!-- 复制按钮：复制后短暂切换为绿色「已复制」 -->
    <button
      type="button"
      class="mt-2.5 flex w-full items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold text-white transition"
      :class="copied ? 'bg-emerald-600' : 'bg-primary hover:bg-primary/90'"
      @click="copyPrompt"
    >
      {{
        copied
          ? `${$t('getting-started.aiPrompt.copied')}`
          : `${$t('getting-started.aiPrompt.copy')}`
      }}
    </button>
  </div>
</template>

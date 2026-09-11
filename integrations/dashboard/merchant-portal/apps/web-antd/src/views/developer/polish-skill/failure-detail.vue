<script setup lang="ts">
import type { PolishSkillTaskFailure } from './type';

import { $t } from '@vben/locales';

import { Tag } from 'ant-design-vue';

defineProps<{
  detail?: PolishSkillTaskFailure;
  skillName?: string;
}>();
</script>

<template>
  <div
    v-if="detail"
    class="rounded-lg border border-red-200 bg-red-50/60 p-3.5 dark:border-red-900/60 dark:bg-red-950/20"
  >
    <div class="mb-3 flex items-center justify-between gap-3">
      <strong class="text-foreground min-w-0 truncate text-sm font-semibold">
        {{ skillName || '-' }}
      </strong>
      <Tag color="error">
        {{ $t('developer.marketplace.status.FAILED') }}
      </Tag>
    </div>

    <div class="flex flex-col gap-3">
      <section
        class="dark:bg-background rounded-lg border border-red-200 bg-white p-3"
      >
        <span class="mb-1 block text-xs font-semibold text-red-600">
          {{ $t('developer.polishSkill.failureReason') }}
        </span>
        <strong class="text-foreground text-sm leading-relaxed">
          {{ detail.failureReason || '-' }}
        </strong>
      </section>

      <div class="flex flex-col gap-2">
        <div class="dark:bg-background rounded-lg border bg-white p-2.5">
          <span class="text-muted-foreground mb-1 block text-xs">
            {{ $t('developer.polishSkill.failedCheck') }}
          </span>
          <code class="text-foreground break-words font-mono text-xs">
            {{ detail.failedCheck || '-' }}
          </code>
        </div>
        <div class="dark:bg-background rounded-lg border bg-white p-2.5">
          <span class="text-muted-foreground mb-1 block text-xs">
            {{ $t('developer.polishSkill.detectedIn') }}
          </span>
          <code class="text-foreground break-words font-mono text-xs">
            {{ detail.detectedIn || '-' }}
          </code>
        </div>
        <div class="dark:bg-background rounded-lg border bg-white p-2.5">
          <span class="text-muted-foreground mb-1 block text-xs">
            {{ $t('developer.polishSkill.reviewRunId') }}
          </span>
          <code class="text-foreground break-words font-mono text-xs">
            {{ detail.reviewRunId || '-' }}
          </code>
        </div>
      </div>

      <section
        class="dark:bg-background rounded-lg border border-red-200 bg-white p-3"
      >
        <span class="mb-1 block text-xs font-semibold text-red-600">
          {{ $t('developer.polishSkill.fixSuggestion') }}
        </span>
        <p class="text-foreground mb-0 text-sm leading-relaxed">
          {{ detail.suggestion || '-' }}
        </p>
        <ol
          v-if="detail.fixSteps?.length"
          class="text-muted-foreground mb-0 mt-2 list-decimal space-y-1 pl-5 text-xs leading-relaxed"
        >
          <li
            v-for="(step, index) in detail.fixSteps"
            :key="`${index}-${step}`"
          >
            {{ step }}
          </li>
        </ol>
      </section>

      <section
        class="dark:bg-background rounded-lg border border-red-200 bg-white p-3"
      >
        <span class="mb-1 block text-xs font-semibold text-red-600">
          {{ $t('developer.polishSkill.impact') }}
        </span>
        <p class="text-foreground mb-0 text-sm leading-relaxed">
          {{ detail.impact || '-' }}
        </p>
      </section>

      <p
        class="text-foreground mb-0 border-l-4 border-red-500 pl-3 text-sm leading-relaxed"
      >
        {{ detail.nextStep || '-' }}
      </p>
    </div>
  </div>
</template>

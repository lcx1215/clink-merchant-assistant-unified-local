<script setup lang="ts">
import type { MerchantSkillSummary } from './type';

import { onMounted, ref } from 'vue';

import { $t } from '@vben/locales';
import { cn } from '@vben/utils';

import { ExportOutlined, UploadOutlined } from '@ant-design/icons-vue';
import { Skeleton, Space } from 'ant-design-vue';

import { merchantSkillSummary } from './api';

defineEmits<{
  preview: [];
  upload: [];
}>();

const summaryLoading = ref(false);
const summary = ref<MerchantSkillSummary>();

async function fetchSummary() {
  summaryLoading.value = true;
  try {
    summary.value = await merchantSkillSummary();
  } finally {
    summaryLoading.value = false;
  }
}

defineExpose({
  refreshSummary: fetchSummary,
});

onMounted(fetchSummary);
</script>

<template>
  <div :class="cn('mb-6 flex items-stretch gap-4')">
    <div
      :class="
        cn(
          'flex flex-1 flex-col justify-center rounded-xl p-6',
          'bg-gradient-to-r from-orange-50 to-white',
          'border border-orange-100',
        )
      "
    >
      <h2 class="text-foreground mb-2 text-2xl font-bold">
        {{ $t('developer.marketplace.title') }}
      </h2>
      <p class="text-muted-foreground mb-5 max-w-2xl text-sm leading-relaxed">
        {{ $t('developer.marketplace.description') }}
      </p>
      <Space :size="12">
        <a-button
          v-access:code="['portal:skillmarketplace:add']"
          type="primary"
          @click="$emit('upload')"
        >
          <template #icon>
            <UploadOutlined />
          </template>
          {{ $t('developer.marketplace.uploadSkill') }}
        </a-button>
        <a-button ghost type="primary" @click="$emit('preview')">
          <template #icon>
            <ExportOutlined />
          </template>
          {{ $t('developer.marketplace.previewListing') }}
        </a-button>
      </Space>
    </div>

    <div :class="cn('flex w-56 flex-col gap-4')">
      <div
        :class="cn('flex flex-1 flex-col justify-center rounded-xl border p-5')"
      >
        <span class="text-muted-foreground text-sm">
          {{ $t('developer.marketplace.publishedSkills') }}
        </span>
        <Skeleton.Input
          v-if="summaryLoading"
          active
          size="small"
          :class="cn('mt-2')"
        />
        <span v-else class="text-foreground mt-1 text-3xl font-bold">
          {{ summary?.publishedSkillCount ?? 0 }}
        </span>
      </div>
      <div
        :class="cn('flex flex-1 flex-col justify-center rounded-xl border p-5')"
      >
        <span class="text-muted-foreground text-sm">
          {{ $t('developer.marketplace.users') }}
        </span>
        <Skeleton.Input
          v-if="summaryLoading"
          active
          size="small"
          :class="cn('mt-2')"
        />
        <span v-else class="text-foreground mt-1 text-3xl font-bold">
          {{ (summary?.usersCount ?? 0).toLocaleString() }}
        </span>
      </div>
    </div>
  </div>
</template>

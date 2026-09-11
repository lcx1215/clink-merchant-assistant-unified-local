<script setup lang="ts">
import { $t } from '@vben/locales';

import { Card, Descriptions, DescriptionsItem } from 'ant-design-vue';

import SectionTitle from './section-title.vue';

defineProps<{
  metadata?: null | Record<string, string>;
}>();
</script>

<template>
  <div v-if="metadata" class="flex flex-col gap-2">
    <SectionTitle>
      {{ $t('pages.common.metadata') }}
    </SectionTitle>
    <Card :bordered="false" size="small" class="flex flex-col justify-between">
      <div class="py-2">
        <Descriptions :column="1" layout="vertical" size="small">
          <DescriptionsItem
            v-for="(value, key) in metadata"
            :key="key"
            :label="key"
          >
            {{ value }}
          </DescriptionsItem>
        </Descriptions>
      </div>
    </Card>
  </div>
</template>

<style lang="scss" scoped>
:deep(.ant-descriptions-item-label) {
  @apply text-sm font-bold text-[#353A44];
}

:deep(.ant-descriptions-item-content) {
  @apply text-sm text-[#353A44];
}

:deep(.ant-descriptions-item) {
  padding-bottom: 12px !important;
}
</style>

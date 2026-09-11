<script setup lang="ts">
import { cn } from '@vben/utils';

import { Card } from 'ant-design-vue';

import { $t } from '#/locales';

const props = withDefaults(defineProps<Props>(), {
  title: 'Live Activity Feed',
  autoRefreshingText: 'Auto-refreshing',
});

const emit = defineEmits<{ errorClick: [objectType: string] }>();

interface Activity {
  name: string;
  processed: string;
  errors: string;
  icon: string;
  key: string;
}

interface Props {
  title?: string;
  autoRefreshingText?: string;
  activities: Activity[];
}
</script>

<template>
  <Card>
    <div class="mb-4 flex items-center justify-between">
      <h2 class="text-lg font-semibold">{{ props.title }}</h2>
      <div class="flex items-center gap-2 text-sm text-green-500">
        <div class="h-2 w-2 rounded-full bg-green-500"></div>
        {{ props.autoRefreshingText }}
      </div>
    </div>
    <div class="flex flex-col gap-3">
      <div
        v-for="activity in props.activities"
        :key="activity.name"
        class="grid grid-cols-4 rounded-lg bg-gray-50 p-3"
      >
        <div class="flex items-center gap-3">
          <div :class="cn('text-xl text-gray-500', activity.icon)"></div>
          <span class="font-medium">{{ activity.name }}</span>
        </div>

        <span class="text-muted-foreground">
          {{ activity.processed }}
          {{ $t('settings.migration.monitor.activity.processed') }}
        </span>

        <span :class="{ 'text-red-500': Number(activity.errors) !== 0 }">
          {{ activity.errors }}
          {{ $t('settings.migration.monitor.activity.errors') }}
        </span>

        <a-button
          v-if="Number(activity.errors) !== 0"
          type="link"
          size="small"
          @click="emit('errorClick', activity.key)"
        >
          View Error
        </a-button>
      </div>
    </div>
  </Card>
</template>

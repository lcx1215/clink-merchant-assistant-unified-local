<script setup lang="ts">
import { Card, Progress } from 'ant-design-vue';

interface Props {
  title?: string;
  subTitle?: string;
  percent: number;
  startedText?: string;
  etaText?: string;
  overallLabel?: string;
}

const props = withDefaults(defineProps<Props>(), {
  title: 'Migration Progress',
  subTitle: 'Copying data from source to destination Stripe account',
  startedText: 'Started 3 days ago',
  etaText: 'Est. 2 hours remaining',
  overallLabel: 'Overall Progress',
});
</script>

<template>
  <Card>
    <h2 class="mb-1 text-lg font-semibold">{{ props.title }}</h2>
    <p class="text-muted-foreground mb-4">{{ props.subTitle }}</p>
    <div class="mb-2 flex items-center justify-between">
      <span class="text-muted-foreground text-sm">{{
        props.overallLabel
      }}</span>
      <span class="text-primary text-sm font-semibold">
        {{ props.percent }}%
      </span>
    </div>
    <Progress :percent="props.percent" :show-info="false" status="active" />
    <div class="mt-2 flex justify-between">
      <span class="text-muted-foreground text-sm">{{ props.startedText }}</span>
      <span class="text-muted-foreground text-sm">{{ props.etaText }}</span>
    </div>
  </Card>
</template>

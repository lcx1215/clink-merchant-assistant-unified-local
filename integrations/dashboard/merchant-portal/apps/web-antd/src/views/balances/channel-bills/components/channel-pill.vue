<script setup lang="ts">
import { computed } from 'vue';

import { getChannelMeta } from '../channel';

const props = defineProps<{ code: string }>();

const meta = computed(() => getChannelMeta(props.code));
const cssClass = computed(() => meta.value?.cssClass ?? 'ch-default');
const label = computed(() => meta.value?.label ?? props.code);
</script>

<template>
  <span class="ch-pill" :class="cssClass">
    <span class="ch-pill__dot" />
    {{ label }}
  </span>
</template>

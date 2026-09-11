<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';

defineOptions({
  name: 'DataInsightMetricCard',
});

const props = withDefaults(
  defineProps<{
    accent?: string;
    helper?: string;
    label: string;
    loading?: boolean;
    value: string;
  }>(),
  {
    accent: '#1677ff',
    helper: '',
    loading: false,
  },
);

const valueRef = ref<HTMLElement>();
const moneyFontSize = ref(28);
const isMoneyValue = computed(() => props.value.includes(' '));
let resizeObserver: ResizeObserver | undefined;

async function fitMoneyValue() {
  if (!isMoneyValue.value) {
    moneyFontSize.value = 28;
    return;
  }

  await nextTick();
  const element = valueRef.value;
  if (!element) {
    return;
  }

  moneyFontSize.value = 28;
  await nextTick();

  const availableWidth = element.clientWidth;
  const contentWidth = element.scrollWidth;
  if (!availableWidth || contentWidth <= availableWidth) {
    return;
  }

  const nextSize = Math.floor((28 * availableWidth) / contentWidth);
  moneyFontSize.value = Math.max(20, Math.min(28, nextSize));
}

onMounted(() => {
  resizeObserver = new ResizeObserver(() => {
    void fitMoneyValue();
  });
  if (valueRef.value) {
    resizeObserver.observe(valueRef.value);
  }
  void fitMoneyValue();
});

onBeforeUnmount(() => {
  resizeObserver?.disconnect();
});

watch(
  () => props.value,
  () => {
    void fitMoneyValue();
  },
);
</script>

<template>
  <article
    class="metric-card"
    :style="{ '--metric-accent': accent }"
  >
    <div class="metric-card-head">
      <span class="metric-marker"></span>
      <span class="metric-label">{{ label }}</span>
      <slot name="label-extra"></slot>
      <span v-if="loading" class="metric-spinner"></span>
    </div>
    <strong
      ref="valueRef"
      class="metric-value"
      :class="{ 'metric-value--money': isMoneyValue }"
      :style="isMoneyValue ? { fontSize: `${moneyFontSize}px` } : undefined"
    >
      {{ value }}
    </strong>
    <em v-if="helper" class="metric-helper">{{ helper }}</em>
  </article>
</template>

<style scoped>
.metric-card {
  position: relative;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-height: 96px;
  padding: 14px;
  background: #fff;
  border: 1px solid #eef1f4;
  border-radius: 8px;
  box-shadow: 0 10px 28px rgb(15 23 42 / 5%);
}

.metric-card::after {
  position: absolute;
  right: -24px;
  bottom: -28px;
  width: 72px;
  height: 72px;
  content: '';
  background: color-mix(in srgb, var(--metric-accent) 12%, transparent);
  border-radius: 50%;
}

.metric-card-head {
  position: relative;
  z-index: 1;
  display: flex;
  align-items: center;
  gap: 8px;
}

.metric-marker {
  display: inline-flex;
  width: 9px;
  height: 9px;
  background: var(--metric-accent);
  border-radius: 3px;
  box-shadow: 0 0 0 5px
    color-mix(in srgb, var(--metric-accent) 13%, transparent);
}

.metric-label {
  color: #667085;
  font-size: 13px;
  font-weight: 600;
}

.metric-spinner {
  margin-left: auto;
  width: 12px;
  height: 12px;
  border: 2px solid rgb(23 92 211 / 24%);
  border-top-color: #175cd3;
  border-radius: 50%;
  animation: metric-spin 0.8s linear infinite;
}

.metric-value {
  position: relative;
  z-index: 1;
  overflow: hidden;
  color: #1d2939;
  font-size: 28px;
  font-weight: 800;
  line-height: 1;
  white-space: nowrap;
}

.metric-value--money {
  letter-spacing: -0.01em;
}

.metric-helper {
  position: relative;
  z-index: 1;
  display: block;
  width: fit-content;
  max-width: 100%;
  padding: 3px 7px;
  color: #667085;
  font-size: 12px;
  font-style: normal;
  line-height: 1.4;
  overflow-wrap: anywhere;
  background: #f8fafc;
  border-radius: 6px;
}

@keyframes metric-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
